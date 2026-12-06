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
import {
  useState,
  useMemo,
  useCallback,
  useImperativeHandle,
  useRef,
} from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { useMediaQuery } from '../../../hooks/use-media-query'
import type { PricingMode, ModelRatioData } from './model-pricing-core'
import type { ModelPricingEditorPanelHandle } from './model-pricing-sheet'
import type { ModelRow } from './model-pricing-snapshots'
import type {
  ModelRatioVisualEditorProps,
  ModelRatioVisualEditorHandle,
} from './model-ratio-visual-editor'
import { useModelPricingPersistence } from './use-model-pricing-persistence'
import { useModelPricingRows } from './use-model-pricing-rows'
import { useModelRatioTable } from './use-model-ratio-table'

export function useModelRatioEditor(
  {
    savedModelPrice,
    savedModelRatio,
    savedCacheRatio,
    savedCreateCacheRatio,
    savedCompletionRatio,
    savedImageRatio,
    savedAudioRatio,
    savedAudioCompletionRatio,
    savedBillingMode,
    savedBillingExpr,
    savedImageResolutionPrices,
    modelPrice,
    modelRatio,
    cacheRatio,
    createCacheRatio,
    completionRatio,
    imageRatio,
    audioRatio,
    audioCompletionRatio,
    billingMode,
    billingExpr,
    imageResolutionPrices,
    candidateModelNames,
    candidateModelsLoading,
    filterMode = 'all',
    onChange,
  }: ModelRatioVisualEditorProps,
  ref: React.ForwardedRef<ModelRatioVisualEditorHandle>
) {
  const { t } = useTranslation()
  const isMobile = useMediaQuery('(max-width: 767px)')
  const [sheetOpen, setSheetOpen] = useState(false)
  const [editorOpen, setEditorOpen] = useState(false)
  const [editData, setEditData] = useState<ModelRatioData | null>(null)
  const editorPanelRef = useRef<ModelPricingEditorPanelHandle>(null)

  const draftPricing = {
    modelPrice,
    modelRatio,
    cacheRatio,
    createCacheRatio,
    completionRatio,
    imageRatio,
    audioRatio,
    audioCompletionRatio,
    billingMode,
    billingExpr,
    imageResolutionPrices,
  }
  const { models } = useModelPricingRows({
    saved: {
      modelPrice: savedModelPrice,
      modelRatio: savedModelRatio,
      cacheRatio: savedCacheRatio,
      createCacheRatio: savedCreateCacheRatio,
      completionRatio: savedCompletionRatio,
      imageRatio: savedImageRatio,
      audioRatio: savedAudioRatio,
      audioCompletionRatio: savedAudioCompletionRatio,
      billingMode: savedBillingMode,
      billingExpr: savedBillingExpr,
      imageResolutionPrices: savedImageResolutionPrices,
    },
    draft: draftPricing,
    filterMode,
    candidateModelNames,
  })

  const modeCounts = useMemo(
    () =>
      models.reduce(
        (acc, model) => {
          const mode =
            model.billingMode === 'per-request' ||
            model.billingMode === 'tiered_expr'
              ? model.billingMode
              : 'per-token'
          acc[mode] += 1
          return acc
        },
        {
          'per-token': 0,
          'per-request': 0,
          tiered_expr: 0,
        } as Record<'per-token' | 'per-request' | 'tiered_expr', number>
      ),
    [models]
  )

  const handleEdit = useCallback(
    (model: ModelRow) => {
      const editableModel = model.draft ?? model.saved ?? model
      let editBillingMode: PricingMode = 'per-token'
      if (editableModel.billingMode === 'tiered_expr') {
        editBillingMode = 'tiered_expr'
      } else if (editableModel.price && editableModel.price !== '') {
        editBillingMode = 'per-request'
      }
      setEditData({
        name: editableModel.name,
        price: editableModel.price,
        ratio: editableModel.ratio,
        cacheRatio: editableModel.cacheRatio,
        createCacheRatio: editableModel.createCacheRatio,
        completionRatio: editableModel.completionRatio,
        imageRatio: editableModel.imageRatio,
        audioRatio: editableModel.audioRatio,
        audioCompletionRatio: editableModel.audioCompletionRatio,
        billingMode: editBillingMode,
        billingExpr: editableModel.billingExpr,
        requestRuleExpr: editableModel.requestRuleExpr,
        imageResolutionPricing: editableModel.imageResolutionPricing,
      })
      setEditorOpen(true)
      if (isMobile) setSheetOpen(true)
    },
    [isMobile]
  )

  const handleAdd = useCallback(() => {
    setEditData(null)
    setEditorOpen(true)
    if (isMobile) setSheetOpen(true)
  }, [isMobile])

  const closeEditor = useCallback(() => {
    setEditData(null)
    setEditorOpen(false)
    setSheetOpen(false)
  }, [])

  const { writePricingOptions } = useModelPricingPersistence(
    draftPricing,
    onChange
  )
  const handleDelete = useCallback(
    (name: string) => {
      writePricingOptions([name])
      if (editData?.name === name) closeEditor()
    },
    [closeEditor, editData?.name, writePricingOptions]
  )

  const table = useModelRatioTable({
    models,
    filterMode,
    onEdit: handleEdit,
    onDelete: handleDelete,
    onSearchChange: closeEditor,
  })

  const handleBatchCopy = useCallback(async () => {
    if (!editData) {
      toast.error(t('Open a source model first'))
      return
    }

    let sourceData = editData
    if (editorOpen && editorPanelRef.current) {
      const committed = await editorPanelRef.current.commitDraft()
      if (!committed) return
      sourceData = committed
    }

    const targetNames = table
      .getFilteredSelectedRowModel()
      .rows.map((row) => row.original.name)

    if (targetNames.length === 0) {
      toast.error(t('Select at least one target model'))
      return
    }

    // Persist to the source model too, so targets never carry pricing the
    // source itself would lose if the editor draft were abandoned.
    if (
      !writePricingOptions(
        [...new Set([sourceData.name, ...targetNames])],
        sourceData
      )
    ) {
      toast.error(t('Failed to save'))
      return
    }
    setEditData(sourceData)
    table.resetRowSelection()
    toast.success(
      t('Applied {{name}} pricing to {{count}} models', {
        name: sourceData.name,
        count: targetNames.length,
      })
    )
  }, [editData, editorOpen, writePricingOptions, t, table])

  useImperativeHandle(
    ref,
    () => ({
      commitOpenEditor: async () => {
        if (!editorOpen || !editorPanelRef.current) return true
        const data = await editorPanelRef.current.commitDraft()
        if (!data) return false
        if (!writePricingOptions([data.name], data)) {
          toast.error(t('Failed to save'))
          return false
        }
        setEditData(data)
        return true
      },
    }),
    [editorOpen, t, writePricingOptions]
  )

  const hasRows = table.getRowModel().rows.length > 0

  let emptyStateText = t('No models configured. Use Add model to get started.')
  if (table.getState().globalFilter) {
    emptyStateText = t('No models match your search')
  } else if (filterMode === 'unset') {
    emptyStateText = candidateModelsLoading
      ? t('Loading...')
      : t('No models with unset prices')
  }

  return {
    isMobile,
    sheetOpen,
    setSheetOpen,
    editorOpen,
    editData,
    editorPanelRef,
    modeCounts,
    handleEdit,
    handleAdd,
    table,
    handleBatchCopy,
    hasRows,
    emptyStateText,
  }
}
