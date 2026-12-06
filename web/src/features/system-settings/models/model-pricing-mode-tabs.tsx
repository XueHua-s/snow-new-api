/* Copyright (C) 2023-2026 QuantumNous */
import { useTranslation } from 'react-i18next'
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@/components/ui/field'
import { FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form'
import { Input } from '@/components/ui/input'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { hasValue, laneConfigs, numericDraftRegex } from './model-pricing-core'
import { PriceInput, PriceLane } from './model-pricing-inputs'
import { TieredPricingEditor } from './tiered-pricing-editor'
export function PricingModeTabs(props: any) {
  const { t } = useTranslation()
  const { pricingMode, handleModeChange, promptPrice, handlePromptPriceChange, lanePrices, laneEnabled, handleLaneToggle, handleLanePriceChange, billingExpr, requestRuleExpr, setBillingExpr, setRequestRuleExpr, editorReloadToken, modelName, form, currencySymbol, isEditMode } = props
                <Tabs
                  value={pricingMode}
                  onValueChange={handleModeChange}
                  className="gap-4"
                >
                  <TabsList className="grid w-full grid-cols-3">
                    <TabsTrigger value="per-token">
                      {t("Per-token")}
                    </TabsTrigger>
                    <TabsTrigger value="per-request">
                      {t("Per-request")}
                    </TabsTrigger>
                    <TabsTrigger value="tiered_expr">
                      {t("Expression")}
                    </TabsTrigger>
                  </TabsList>

                  <TabsContent value="per-token" className="pt-0">
                    <FieldGroup className="gap-5">
                      <Field>
                        <FieldLabel>{t("Input price")}</FieldLabel>
                        <PriceInput
                          value={promptPrice}
                          placeholder="3"
                          onChange={handlePromptPriceChange}
                        />
                        <FieldDescription>
                          {t("Price per 1M input tokens.")}
                        </FieldDescription>
                      </Field>

                      <div className="grid gap-3 sm:grid-cols-[repeat(auto-fit,minmax(400px,1fr))]">
                        {laneConfigs.map((lane) => {
                          const disabled =
                            lane.key === "audioOutput" &&
                            (!laneEnabled.audioInput ||
                              !hasValue(lanePrices.audioInput));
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
                          );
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
                              <FieldLabel>{t("Fixed price")}</FieldLabel>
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
                                      const value = event.target.value;
                                      if (numericDraftRegex.test(value)) {
                                        field.onChange(value);
                                      }
                                    }}
                                  />
                                  <InputGroupAddon align="inline-end">
                                    {t("per request")}
                                  </InputGroupAddon>
                                </InputGroup>
                              </FormControl>
                              <FieldDescription>
                                {t(
                                  "Cost per request, regardless of tokens used.",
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
}
