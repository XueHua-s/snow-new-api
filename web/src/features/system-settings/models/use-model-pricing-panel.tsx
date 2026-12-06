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
import { zodResolver } from '@hookform/resolvers/zod'
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useState,
} from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'

import {
  createImagePricingDraft,
  formatImageResolutionPricing,
  resolveImagePricingDraft,
} from './image-resolution-pricing'
import {
  buildPreviewRows,
  createModelPricingSchema,
  hasValue,
  laneConfigs,
  toNumberOrNull,
  type ModelPricingFormValues,
  type ModelRatioData,
  type PricingMode,
} from './model-pricing-core'
import type {
  ModelPricingEditorPanelProps,
  ModelPricingEditorPanelHandle,
} from './model-pricing-sheet'
import { useAdminCurrencySymbol } from './pricing-format'
import { useTokenPricingLanes } from './use-token-pricing-lanes'

export function useModelPricingPanel(
  { editData, onSave }: ModelPricingEditorPanelProps,
  ref: React.ForwardedRef<ModelPricingEditorPanelHandle>
) {
  const { t } = useTranslation()
  const currencySymbol = useAdminCurrencySymbol()
  const [pricingMode, setPricingMode] = useState<PricingMode>('per-token')
  const [billingExpr, setBillingExpr] = useState('')
  const [requestRuleExpr, setRequestRuleExpr] = useState('')
  const [editorReloadToken, setEditorReloadToken] = useState(0)
  const [imagePricingDraft, setImagePricingDraft] = useState(() =>
    createImagePricingDraft(editData?.imageResolutionPricing)
  )

  const isEditMode = !!editData

  const form = useForm<ModelPricingFormValues>({
    resolver: zodResolver(createModelPricingSchema(t)),
    defaultValues: {
      name: '',
      price: '',
      ratio: '',
      cacheRatio: '',
      createCacheRatio: '',
      completionRatio: '',
      imageRatio: '',
      audioRatio: '',
      audioCompletionRatio: '',
    },
  })

  const {
    promptPrice,
    lanePrices,
    laneEnabled,
    handlePromptPriceChange,
    handleLanePriceChange,
    handleLaneToggle,
  } = useTokenPricingLanes(form, editData)

  useEffect(() => {
    setImagePricingDraft(
      createImagePricingDraft(editData?.imageResolutionPricing)
    )

    form.reset({
      name: editData?.name ?? '',
      price: editData?.price ?? '',
      ratio: editData?.ratio ?? '',
      cacheRatio: editData?.cacheRatio ?? '',
      createCacheRatio: editData?.createCacheRatio ?? '',
      completionRatio: editData?.completionRatio ?? '',
      imageRatio: editData?.imageRatio ?? '',
      audioRatio: editData?.audioRatio ?? '',
      audioCompletionRatio: editData?.audioCompletionRatio ?? '',
    })
    let mode: PricingMode = 'per-token'
    if (editData?.billingMode === 'tiered_expr') mode = 'tiered_expr'
    else if (editData?.price) mode = 'per-request'
    setPricingMode(mode)
    setBillingExpr(editData?.billingExpr ?? '')
    setRequestRuleExpr(editData?.requestRuleExpr ?? '')
    setEditorReloadToken((token) => token + 1)
  }, [editData, form])

  const handleModeChange = (value: string) => {
    const nextMode = value as PricingMode
    setPricingMode(nextMode)
    if (nextMode === 'tiered_expr' && !billingExpr) {
      setBillingExpr('tier("base", p * 0 + c * 0)')
    }
  }

  const watchedValues = form.watch()
  const previewRows = useMemo(
    () =>
      buildPreviewRows(
        watchedValues,
        pricingMode,
        billingExpr,
        requestRuleExpr,
        promptPrice,
        lanePrices,
        laneEnabled,
        t,
        currencySymbol
      ),
    [
      billingExpr,
      currencySymbol,
      laneEnabled,
      lanePrices,
      pricingMode,
      promptPrice,
      requestRuleExpr,
      t,
      watchedValues,
    ]
  )

  const missingPromptPrice =
    pricingMode === 'per-token' &&
    toNumberOrNull(promptPrice) === null &&
    laneConfigs.some(({ key }) => laneEnabled[key] && hasValue(lanePrices[key]))
  const missingAudioInputPrice =
    pricingMode === 'per-token' &&
    laneEnabled.audioOutput &&
    !hasValue(lanePrices.audioInput)

  const warnings = useMemo(() => {
    const nextWarnings: string[] = []
    const hasConflict =
      !!editData?.price &&
      [
        editData.ratio,
        editData.completionRatio,
        editData.cacheRatio,
        editData.createCacheRatio,
        editData.imageRatio,
        editData.audioRatio,
        editData.audioCompletionRatio,
      ].some(hasValue)

    if (hasConflict) {
      nextWarnings.push(
        t(
          'This model has both fixed-price and token-price settings. Saving the current mode will rewrite the conflicting fields.'
        )
      )
    }

    if (missingPromptPrice) {
      nextWarnings.push(
        t('Input price is required before saving dependent prices.')
      )
    }

    if (missingAudioInputPrice) {
      nextWarnings.push(t('Audio output price requires an audio input price.'))
    }

    return nextWarnings
  }, [editData, missingAudioInputPrice, missingPromptPrice, t])

  const validatePricingValues = useCallback(() => {
    if (missingPromptPrice) {
      form.setError('ratio', {
        message: t('Input price is required before saving dependent prices.'),
      })
      return false
    }

    if (missingAudioInputPrice) {
      form.setError('audioRatio', {
        message: t('Audio output price requires an audio input price.'),
      })
      return false
    }

    return true
  }, [form, missingAudioInputPrice, missingPromptPrice, t])

  const buildSubmitData = useCallback(
    (values: ModelPricingFormValues, imageResolutionPricing?: string) => {
      const data: ModelRatioData = {
        name: values.name.trim(),
        imageResolutionPricing,
        billingMode: pricingMode,
        price: values.price || '',
        ratio: values.ratio || '',
        cacheRatio: values.cacheRatio || '',
        createCacheRatio: values.createCacheRatio || '',
        completionRatio: values.completionRatio || '',
        imageRatio: values.imageRatio || '',
        audioRatio: values.audioRatio || '',
        audioCompletionRatio: values.audioCompletionRatio || '',
      }

      if (pricingMode === 'tiered_expr') {
        data.billingExpr = billingExpr
        data.requestRuleExpr = requestRuleExpr
      }

      return data
    },
    [billingExpr, pricingMode, requestRuleExpr]
  )

  useImperativeHandle(
    ref,
    () => ({
      commitDraft: async () => {
        const isValid = await form.trigger()
        if (!isValid || !validatePricingValues()) return null
        const imagePricing = resolveImagePricingDraft(imagePricingDraft)
        if (!imagePricing.valid) return null
        return buildSubmitData(
          form.getValues(),
          imagePricing.pricing
            ? formatImageResolutionPricing(imagePricing.pricing)
            : undefined
        )
      },
    }),
    [form, validatePricingValues, buildSubmitData, imagePricingDraft]
  )

  const showActions = Boolean(onSave)

  return {
    pricingMode,
    promptPrice,
    lanePrices,
    laneEnabled,
    billingExpr,
    setBillingExpr,
    requestRuleExpr,
    setRequestRuleExpr,
    editorReloadToken,
    imagePricingDraft,
    setImagePricingDraft,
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
  }
}
