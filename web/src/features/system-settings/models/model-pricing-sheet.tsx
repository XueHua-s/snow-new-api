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
import { AlertTriangle, Save } from 'lucide-react'
import { forwardRef } from 'react'
import { useTranslation } from 'react-i18next'

import { sideDrawerContentClassName } from '@/components/drawer-layout'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '@/components/ui/input-group'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { cn } from '@/lib/utils'

import {
  hasValue,
  laneConfigs,
  numericDraftRegex,
  type ModelRatioData,
} from './model-pricing-core'
import { PriceInput, PriceLane } from './model-pricing-inputs'
import { TieredPricingEditor } from './tiered-pricing-editor'
import { useAdminCurrencySymbol } from './pricing-format'
import { ImageResolutionPricingEditor } from './image-resolution-pricing-editor'
import { useModelPricingPanel } from './use-model-pricing-panel'

type ModelPricingSheetProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  editData?: ModelRatioData | null
  imageResolutionPrices?: string
  onImageResolutionChange?: (model: string, value: string) => void
  onSave?: () => void | Promise<void>
  isSaving?: boolean
}

export type ModelPricingEditorPanelProps = Omit<
  ModelPricingSheetProps,
  'open' | 'onOpenChange'
> & {
  className?: string
}

export type ModelPricingEditorPanelHandle = {
  commitDraft: () => Promise<ModelRatioData | null>
}

export const ModelPricingSheet = forwardRef<
  ModelPricingEditorPanelHandle,
  ModelPricingSheetProps
>(function ModelPricingSheet(
  {
    open,
    onOpenChange,
    editData,
    imageResolutionPrices,
    onImageResolutionChange,
    onSave,
    isSaving,
  },
  ref
) {
  const { t } = useTranslation()
  const title = editData ? t('Edit model pricing') : t('Add model pricing')
  const description = editData?.name || t('New model')

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className={sideDrawerContentClassName('sm:max-w-2xl')}
      >
        <SheetHeader className="sr-only">
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription>{description}</SheetDescription>
        </SheetHeader>
        <ModelPricingEditorPanel
          ref={ref}
          editData={editData}
          imageResolutionPrices={
            editData?.imageResolutionPricing ?? imageResolutionPrices
          }
          onImageResolutionChange={onImageResolutionChange}
          onSave={onSave}
          isSaving={isSaving}
          className="h-full rounded-none border-0"
        />
      </SheetContent>
    </Sheet>
  )
})

export const ModelPricingEditorPanel = forwardRef<
  ModelPricingEditorPanelHandle,
  ModelPricingEditorPanelProps
>(function ModelPricingEditorPanel(
  {
    editData,
    className,
    onSave,
    isSaving,
    imageResolutionPrices,
    onImageResolutionChange,
  }: ModelPricingEditorPanelProps,
  ref: React.ForwardedRef<ModelPricingEditorPanelHandle>
) {
  const { t } = useTranslation()
  const currencySymbol = useAdminCurrencySymbol()
  const {
    pricingMode,
    promptPrice,
    lanePrices,
    laneEnabled,
    billingExpr,
    setBillingExpr,
    requestRuleExpr,
    setRequestRuleExpr,
    imagePricingDraft,
    setImagePricingDraft,
    editorReloadToken,
    isEditMode,
    form,
    handlePromptPriceChange,
    handleLanePriceChange,
    handleLaneToggle,
    handleModeChange,
    watchedValues,
    previewRows,
    warnings,
    showActions,
  } = useModelPricingPanel(
    {
      editData,
      className,
      onSave,
      isSaving,
      imageResolutionPrices,
      onImageResolutionChange,
    },
    ref
  )
  return (
    <div
      className={cn(
        'bg-background flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border',
        className
      )}
    >
      <div className="border-b p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="truncate text-base font-medium">
              {isEditMode ? t('Edit model pricing') : t('Add model pricing')}
            </h3>
          </div>
        </div>
      </div>

      <Form {...form}>
        <form
          onSubmit={(event) => event.preventDefault()}
          className="flex min-h-0 flex-1 flex-col"
          autoComplete="off"
        >
          <div className="min-h-0 flex-1 overflow-y-auto p-4 pb-6">
            <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(220px,260px)]">
              <FieldGroup>
                <ImageResolutionPricingEditor
                  modelName={watchedValues.name}
                  value={imagePricingDraft}
                  onChange={(value) => {
                    setImagePricingDraft(value)
                    onImageResolutionChange?.(watchedValues.name, value)
                  }}
                />
                {warnings.length > 0 && (
                  <Alert variant="destructive">
                    <AlertTriangle data-icon="inline-start" />
                    <AlertDescription>
                      <div className="flex flex-col gap-1">
                        {warnings.map((warning) => (
                          <span key={warning}>{warning}</span>
                        ))}
                      </div>
                    </AlertDescription>
                  </Alert>
                )}

                <FormField
                  control={form.control}
                  name="name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>{t('Model name')}</FormLabel>
                      <FormControl>
                        <Input
                          placeholder={t('gpt-4')}
                          {...field}
                          disabled={isEditMode}
                        />
                      </FormControl>
                      <FormDescription>
                        {t(
                          'The exact model identifier as used in API requests.'
                        )}
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <Tabs
                  value={pricingMode}
                  onValueChange={handleModeChange}
                  className="gap-4"
                >
                  <TabsList className="grid w-full grid-cols-3">
                    <TabsTrigger value="per-token">
                      {t('Per-token')}
                    </TabsTrigger>
                    <TabsTrigger value="per-request">
                      {t('Per-request')}
                    </TabsTrigger>
                    <TabsTrigger value="tiered_expr">
                      {t('Expression')}
                    </TabsTrigger>
                  </TabsList>

                  <TabsContent value="per-token" className="pt-0">
                    <FieldGroup className="gap-5">
                      <Field>
                        <FieldLabel>{t('Input price')}</FieldLabel>
                        <PriceInput
                          value={promptPrice}
                          placeholder="3"
                          onChange={handlePromptPriceChange}
                        />
                        <FieldDescription>
                          {t('Price per 1M input tokens.')}
                        </FieldDescription>
                      </Field>

                      <div className="grid gap-3 sm:grid-cols-[repeat(auto-fit,minmax(400px,1fr))]">
                        {laneConfigs.map((lane) => {
                          const disabled =
                            lane.key === 'audioOutput' &&
                            (!laneEnabled.audioInput ||
                              !hasValue(lanePrices.audioInput))
                          return (
                            <PriceLane
                              key={lane.key}
                              title={t(lane.titleKey)}
                              description={t(lane.descriptionKey)}
                              placeholder={lane.placeholder}
                              value={lanePrices[lane.key]}
                              enabled={laneEnabled[lane.key]}
                              disabled={disabled}
                              onEnabledChange={(checked) =>
                                handleLaneToggle(lane.key, checked)
                              }
                              onChange={(value) =>
                                handleLanePriceChange(lane.key, value)
                              }
                            />
                          )
                        })}
                      </div>
                    </FieldGroup>
                  </TabsContent>

                  <TabsContent value="per-request" className="pt-0">
                    <FieldGroup className="gap-5">
                      <FormField
                        control={form.control}
                        name="price"
                        render={({ field }) => (
                          <FormItem className="contents">
                            <Field>
                              <FieldLabel>{t('Fixed price')}</FieldLabel>
                              <FormControl>
                                <InputGroup>
                                  <InputGroupAddon>
                                    {currencySymbol}
                                  </InputGroupAddon>
                                  <InputGroupInput
                                    inputMode="decimal"
                                    placeholder="0.01"
                                    {...field}
                                    onChange={(event) => {
                                      const value = event.target.value
                                      if (numericDraftRegex.test(value)) {
                                        field.onChange(value)
                                      }
                                    }}
                                  />
                                  <InputGroupAddon align="inline-end">
                                    {t('per request')}
                                  </InputGroupAddon>
                                </InputGroup>
                              </FormControl>
                              <FieldDescription>
                                {t(
                                  'Cost per request, regardless of tokens used.'
                                )}
                              </FieldDescription>
                              <FormMessage />
                            </Field>
                          </FormItem>
                        )}
                      />
                    </FieldGroup>
                  </TabsContent>

                  <TabsContent value="tiered_expr" className="pt-0">
                    <FieldGroup className="gap-5">
                      <TieredPricingEditor
                        key={editorReloadToken}
                        modelName={watchedValues.name}
                        billingExpr={billingExpr}
                        requestRuleExpr={requestRuleExpr}
                        onBillingExprChange={setBillingExpr}
                        onRequestRuleExprChange={setRequestRuleExpr}
                      />
                    </FieldGroup>
                  </TabsContent>
                </Tabs>
              </FieldGroup>

              <aside className="bg-muted/20 sticky top-0 rounded-lg border">
                <div className="border-b px-3 py-2">
                  <div className="text-sm font-medium">{t('Preview')}</div>
                </div>
                <div className="divide-y">
                  {previewRows.map((row) => (
                    <div key={row.key} className="grid gap-1 px-3 py-2.5">
                      <span className="text-muted-foreground text-xs">
                        {row.label}
                      </span>
                      <span
                        className={cn(
                          'min-w-0 text-sm',
                          row.multiline
                            ? 'font-mono text-xs leading-5 break-words whitespace-pre-wrap'
                            : 'truncate'
                        )}
                      >
                        {row.value}
                      </span>
                    </div>
                  ))}
                </div>
              </aside>
            </div>
          </div>
          {showActions && (
            <div className="bg-background/95 supports-[backdrop-filter]:bg-background/80 shrink-0 border-t p-3 backdrop-blur">
              <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                {onSave && (
                  <Button
                    type="button"
                    onClick={onSave}
                    disabled={isSaving}
                    className="w-full sm:w-auto"
                  >
                    <Save data-icon="inline-start" />
                    {isSaving ? t('Saving...') : t('Save model prices')}
                  </Button>
                )}
              </div>
            </div>
          )}
        </form>
      </Form>
    </div>
  )
})

export type { ModelRatioData } from './model-pricing-core'
