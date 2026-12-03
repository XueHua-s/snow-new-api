/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { useQuery } from '@tanstack/react-query'
import { useState, useEffect, useId, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Dialog } from '@/components/dialog'
import { Button } from '@/components/ui/button'
import { ComboboxInput } from '@/components/ui/combobox-input'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { getStatusServerAddress, useStatus } from '@/hooks/use-status'
import { getUserModels } from '@/lib/api'

import {
  buildCCSwitchImportLink,
  type CCSwitchApp,
  type CCSwitchModels,
} from '../../lib/cc-switch-import'

const APP_CONFIGS = {
  claude: {
    label: 'Claude',
    defaultName: 'My Claude',
    modelFields: [
      { key: 'primary', labelKey: 'Primary Model', required: true },
      { key: 'haiku', labelKey: 'Haiku Model', required: false },
      { key: 'sonnet', labelKey: 'Sonnet Model', required: false },
      { key: 'opus', labelKey: 'Opus Model', required: false },
    ],
  },
  codex: {
    label: 'Codex',
    defaultName: 'My Codex',
    modelFields: [
      { key: 'primary', labelKey: 'Primary Model', required: true },
    ],
  },
  gemini: {
    label: 'Gemini',
    defaultName: 'My Gemini',
    modelFields: [
      { key: 'primary', labelKey: 'Primary Model', required: true },
    ],
  },
} as const

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  tokenKey: string
}

export function CCSwitchDialog(props: Props) {
  const { t } = useTranslation()
  const nameInputId = useId()
  const modelInputId = useId()
  const [app, setApp] = useState<CCSwitchApp>('claude')
  const [name, setName] = useState<string>(APP_CONFIGS.claude.defaultName)
  const [models, setModels] = useState<CCSwitchModels>({})
  const [hasInvalidAddress, setHasInvalidAddress] = useState(false)

  const { status } = useStatus()
  const { data: modelsData } = useQuery({
    queryKey: ['user-models-ccswitch'],
    queryFn: getUserModels,
    enabled: props.open,
    staleTime: 5 * 60 * 1000,
  })

  const modelOptions = useMemo(() => {
    const items = modelsData?.data ?? []
    return items.map((m) => ({ value: m, label: m }))
  }, [modelsData?.data])

  useEffect(() => {
    if (props.open) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setModels({})

      setApp('claude')

      setName(APP_CONFIGS.claude.defaultName)
      setHasInvalidAddress(false)
    }
  }, [props.open])

  const currentConfig = APP_CONFIGS[app]

  const handleAppChange = (val: string) => {
    const appVal = val as CCSwitchApp
    setApp(appVal)
    setName(APP_CONFIGS[appVal].defaultName)
    setModels({})
  }

  const handleSubmit = () => {
    const primary = models.primary?.trim()
    if (!primary) {
      toast.warning(t('Please select a primary model'))
      return
    }
    const url = buildCCSwitchImportLink({
      app,
      name,
      models: {
        primary,
        haiku: models.haiku?.trim(),
        sonnet: models.sonnet?.trim(),
        opus: models.opus?.trim(),
      },
      apiKey: props.tokenKey,
      serverAddress: getStatusServerAddress(status),
      dashboardOrigin: window.location.origin,
    })
    if (!url) {
      setHasInvalidAddress(true)
      return
    }
    window.open(url, '_blank')
    props.onOpenChange(false)
  }

  return (
    <Dialog
      open={props.open}
      onOpenChange={props.onOpenChange}
      title={t('Import to CC Switch')}
      contentClassName='sm:max-w-md'
      contentHeight='auto'
      bodyClassName={
        currentConfig.modelFields.length === 1 ? 'space-y-4 pb-52' : 'space-y-4'
      }
      footer={
        <>
          <Button variant='outline' onClick={() => props.onOpenChange(false)}>
            {t('Cancel')}
          </Button>
          <Button onClick={handleSubmit}>{t('Open CC Switch')}</Button>
        </>
      }
    >
      <div className='space-y-4'>
        {hasInvalidAddress && (
          <p role='alert' className='text-destructive text-sm'>
            {t('Provide a valid URL starting with http:// or https://')}
          </p>
        )}
        <div className='space-y-2'>
          <Label>{t('Application')}</Label>
          <RadioGroup
            value={app}
            onValueChange={handleAppChange}
            className='flex gap-4'
          >
            {(
              Object.entries(APP_CONFIGS) as [
                CCSwitchApp,
                (typeof APP_CONFIGS)[CCSwitchApp],
              ][]
            ).map(([key, cfg]) => (
              <div key={key} className='flex items-center gap-2'>
                <RadioGroupItem value={key} id={`app-${key}`} />
                <Label htmlFor={`app-${key}`} className='cursor-pointer'>
                  {cfg.label}
                </Label>
              </div>
            ))}
          </RadioGroup>
        </div>

        <div className='space-y-2'>
          <Label htmlFor={nameInputId}>{t('Name')}</Label>
          <Input
            id={nameInputId}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={currentConfig.defaultName}
          />
        </div>

        {currentConfig.modelFields.map((field) => (
          <div key={field.key} className='space-y-2'>
            <Label htmlFor={`${modelInputId}-${field.key}`}>
              {t(field.labelKey)}
              {field.required && (
                <span aria-hidden='true' className='text-destructive ml-0.5'>
                  *
                </span>
              )}
            </Label>
            <ComboboxInput
              id={`${modelInputId}-${field.key}`}
              allowCustomValue
              options={modelOptions}
              value={models[field.key] || ''}
              onValueChange={(v) =>
                setModels((prev) => ({ ...prev, [field.key]: v }))
              }
              placeholder={t('Select or enter model name')}
              emptyText={t('No models found')}
            />
          </div>
        ))}
      </div>
    </Dialog>
  )
}
