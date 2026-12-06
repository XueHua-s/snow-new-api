/*
Copyright (C) 2023-2026 QuantumNous
*/
import { useTranslation } from "react-i18next";
import { cn } from "@/lib/utils";

function PricingPreview({
  rows,
}: {
  rows: Array<{
    key: string;
    label: string;
    value: string;
    multiline?: boolean;
  }>;
}) {
  const { t } = useTranslation();
  return (
    <aside className="bg-muted/20 sticky top-0 rounded-lg border">
      <div className="border-b px-3 py-2">
        <div className="text-sm font-medium">{t("Preview")}</div>
      </div>
      <div className="divide-y">
        {rows.map((row) => (
          <div key={row.key} className="grid gap-1 px-3 py-2.5">
            <span className="text-muted-foreground text-xs">{row.label}</span>
            <span
              className={cn(
                "min-w-0 text-sm",
                row.multiline
                  ? "font-mono text-xs leading-5 break-words whitespace-pre-wrap"
                  : "truncate",
              )}
            >
              {row.value}
            </span>
          </div>
        ))}
      </div>
    </aside>
  );
}

export { PricingPreview };
