/*
Copyright (C) 2023-2026 QuantumNous
*/
import type { ModelRatioVisualEditorProps } from "./model-ratio-visual-editor-content";

export function areModelRatioVisualEditorPropsEqual(
  prevProps: ModelRatioVisualEditorProps,
  nextProps: ModelRatioVisualEditorProps,
): boolean {
  return (
    prevProps.savedModelPrice === nextProps.savedModelPrice &&
    prevProps.savedModelRatio === nextProps.savedModelRatio &&
    prevProps.savedCacheRatio === nextProps.savedCacheRatio &&
    prevProps.savedCreateCacheRatio === nextProps.savedCreateCacheRatio &&
    prevProps.savedCompletionRatio === nextProps.savedCompletionRatio &&
    prevProps.savedImageRatio === nextProps.savedImageRatio &&
    prevProps.savedAudioRatio === nextProps.savedAudioRatio &&
    prevProps.savedAudioCompletionRatio ===
      nextProps.savedAudioCompletionRatio &&
    prevProps.savedBillingMode === nextProps.savedBillingMode &&
    prevProps.savedBillingExpr === nextProps.savedBillingExpr &&
    prevProps.modelPrice === nextProps.modelPrice &&
    prevProps.modelRatio === nextProps.modelRatio &&
    prevProps.cacheRatio === nextProps.cacheRatio &&
    prevProps.createCacheRatio === nextProps.createCacheRatio &&
    prevProps.completionRatio === nextProps.completionRatio &&
    prevProps.imageRatio === nextProps.imageRatio &&
    prevProps.audioRatio === nextProps.audioRatio &&
    prevProps.audioCompletionRatio === nextProps.audioCompletionRatio &&
    prevProps.billingMode === nextProps.billingMode &&
    prevProps.billingExpr === nextProps.billingExpr &&
    prevProps.savedImageResolutionPrices ===
      nextProps.savedImageResolutionPrices &&
    prevProps.imageResolutionPrices === nextProps.imageResolutionPrices &&
    prevProps.candidateModelNames === nextProps.candidateModelNames &&
    prevProps.candidateModelsLoading === nextProps.candidateModelsLoading &&
    prevProps.filterMode === nextProps.filterMode &&
    prevProps.onChange === nextProps.onChange &&
    prevProps.onSave === nextProps.onSave &&
    prevProps.isSaving === nextProps.isSaving
  );
}
