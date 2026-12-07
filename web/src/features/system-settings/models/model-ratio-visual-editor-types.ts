/*
Copyright (C) 2023-2026 QuantumNous
*/
export type ModelRatioVisualEditorProps = {
  savedModelPrice: string;
  savedModelRatio: string;
  savedCacheRatio: string;
  savedCreateCacheRatio: string;
  savedCompletionRatio: string;
  savedImageRatio: string;
  savedAudioRatio: string;
  savedAudioCompletionRatio: string;
  savedBillingMode: string;
  savedBillingExpr: string;
  savedImageResolutionPrices: string;
  modelPrice: string;
  modelRatio: string;
  cacheRatio: string;
  createCacheRatio: string;
  completionRatio: string;
  imageRatio: string;
  audioRatio: string;
  audioCompletionRatio: string;
  billingMode: string;
  billingExpr: string;
  imageResolutionPrices: string;
  candidateModelNames?: string[];
  candidateModelsLoading?: boolean;
  filterMode?: "all" | "unset";
  onChange: (field: string, value: string) => void;
  onSave: () => void | Promise<void>;
  isSaving: boolean;
};

export type ModelRatioVisualEditorHandle = {
  commitOpenEditor: () => Promise<boolean>;
};
