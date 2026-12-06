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
import { forwardRef } from "react";
import { useTranslation } from "react-i18next";

import { sideDrawerContentClassName } from "@/components/drawer-layout";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";

import type { ModelRatioData } from "./model-pricing-core";
import { ModelPricingEditorPanel, type ModelPricingEditorPanelHandle } from "./model-pricing-editor-panel";

type ModelPricingSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editData?: ModelRatioData | null;
  imageResolutionPrices?: string;
  onImageResolutionChange?: (model: string, value: string) => void;
  onSave?: () => void | Promise<void>;
  isSaving?: boolean;
};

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
  ref,
) {
  const { t } = useTranslation();
  const title = editData ? t("Edit model pricing") : t("Add model pricing");
  const description = editData?.name || t("New model");

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        className={sideDrawerContentClassName("sm:max-w-2xl")}
      >
        <SheetHeader className="sr-only">
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription>{description}</SheetDescription>
        </SheetHeader>
        <ModelPricingEditorPanel
          ref={ref}
          editData={editData}
          imageResolutionPrices={editData?.imageResolutionPricing ?? ""}
          onImageResolutionChange={onImageResolutionChange}
          onSave={onSave}
          isSaving={isSaving}
          className="h-full rounded-none border-0"
        />
      </SheetContent>
    </Sheet>
  );
});

export { ModelPricingEditorPanel } from "./model-pricing-editor-panel";
export type {
  ModelPricingEditorPanelHandle,
  ModelPricingEditorPanelProps,
} from "./model-pricing-editor-panel";

export type { ModelRatioData } from "./model-pricing-core";
