'use client';

import { useQuery } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { Controller, useFieldArray, useWatch } from 'react-hook-form';
import type { UseFormReturn } from 'react-hook-form';
import { Combobox } from '@/components/forms/combobox';
import { DecimalInput, MoneyInput } from '@/components/forms/decimal-input';
import { describedBy, FormField } from '@/components/forms/form-field';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { allOptions, partsKey, units } from '@/features/spare-parts/api';
import type { SparePart } from '@/features/spare-parts/api';
import { formatMoney } from '@/lib/formatters';
import type { JobOrderFormValues } from './schemas';
import { previewLineTotal, previewOrderTotals } from './totals';

type Form = UseFormReturn<JobOrderFormValues>;
const MAX_LINES = 100;
export const EMPTY_LINE = {
  sparePartId: '',
  description: '',
  quantity: '',
  unit: '',
  unitPrice: '',
  remarks: '',
};

const peso = (amount: string | null) =>
  amount ? formatMoney({ amount, currency: 'PHP' }) : '—';

/**
 * §4.10 MaterialsEditor: rows of an optional part picker or a description,
 * quantity, unit, unit price, and remarks. Picking a part fills the name, unit,
 * and last price. Line totals and the order totals update as you type; the
 * server's figures are the record.
 */
export function MaterialsEditor({ form }: { form: Form }) {
  const lines = useFieldArray({ control: form.control, name: 'materials' });
  const parts = useQuery({
    queryKey: [...partsKey, 'picker'],
    queryFn: ({ signal }) =>
      allOptions<SparePart>('/spare-parts', { isActive: 'true' }, signal),
    retry: false,
    staleTime: 60_000,
  });
  const partOptions = (parts.data ?? []).map((part) => ({
    value: part.id,
    label: `${part.code} · ${part.name}`,
  }));
  const [materials, otherCost] = useWatch({
    control: form.control,
    name: ['materials', 'otherCost'],
  });
  const totals = previewOrderTotals(materials, otherCost);

  function pickPart(index: number, id: string): void {
    const part = parts.data?.find((option) => option.id === id);
    const set = (
      name: 'sparePartId' | 'description' | 'unit' | 'unitPrice',
      value: string,
    ) =>
      form.setValue(`materials.${index}.${name}`, value, {
        shouldDirty: true,
        shouldValidate: name !== 'sparePartId',
      });
    set('sparePartId', id);
    if (!part) return;
    set('description', part.name);
    set('unit', units[part.unit]);
    if (part.lastUnitPrice) set('unitPrice', part.lastUnitPrice.amount);
  }

  return (
    <div className="space-y-4">
      {lines.fields.length === 0 && (
        <p className="text-sm text-muted-foreground">No materials yet.</p>
      )}
      <ol className="space-y-4">
        {lines.fields.map((line, index) => (
          <li key={line.id}>
            <fieldset
              aria-label={`Material line ${index + 1}`}
              className="grid gap-4 rounded-xl border bg-card p-4 shadow-surface"
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-medium">Line {index + 1}</p>
                <div className="flex gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Move line ${index + 1} up`}
                    disabled={index === 0}
                    onClick={() => lines.move(index, index - 1)}
                  >
                    <ArrowUp aria-hidden />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Move line ${index + 1} down`}
                    disabled={index === lines.fields.length - 1}
                    onClick={() => lines.move(index, index + 1)}
                  >
                    <ArrowDown aria-hidden />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Remove line ${index + 1}`}
                    onClick={() => lines.remove(index)}
                  >
                    <Trash2 aria-hidden />
                  </Button>
                </div>
              </div>
              <MaterialFields
                form={form}
                index={index}
                partOptions={partOptions}
                isLoadingParts={parts.isPending}
                onPickPart={(id) => pickPart(index, id)}
              />
            </fieldset>
          </li>
        ))}
      </ol>
      <Button
        type="button"
        variant="outline"
        disabled={lines.fields.length >= MAX_LINES}
        onClick={() => lines.append(EMPTY_LINE)}
      >
        <Plus aria-hidden /> Add material
      </Button>
      <dl
        aria-label="Totals"
        className="grid gap-4 rounded-xl border bg-card px-5 py-4 shadow-surface sm:grid-cols-2"
      >
        <div className="grid gap-1">
          <dt className="text-[13px] text-muted-foreground">Materials cost</dt>
          <dd className="font-mono text-lg font-semibold">
            {peso(totals.materialsCost)}
          </dd>
        </div>
        <div className="grid gap-1">
          <dt className="text-[13px] text-muted-foreground">
            Total (materials + other cost)
          </dt>
          <dd className="font-mono text-lg font-semibold">
            {peso(totals.totalCost)}
          </dd>
        </div>
      </dl>
    </div>
  );
}

function MaterialFields({
  form,
  index,
  partOptions,
  isLoadingParts,
  onPickPart,
}: {
  form: Form;
  index: number;
  partOptions: { value: string; label: string }[];
  isLoadingParts: boolean;
  onPickPart: (id: string) => void;
}) {
  const [quantity, unitPrice] = useWatch({
    control: form.control,
    name: [`materials.${index}.quantity`, `materials.${index}.unitPrice`],
  });
  const errors = form.formState.errors.materials?.[index];
  const descriptionId = `materials-${index}-description`;
  const unitId = `materials-${index}-unit`;
  const remarksId = `materials-${index}-remarks`;
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2">
        <Controller
          name={`materials.${index}.sparePartId`}
          control={form.control}
          render={({ field }) => (
            <Combobox
              label="Spare part"
              optional
              options={partOptions}
              value={field.value}
              onChange={onPickPart}
              disabled={isLoadingParts}
            />
          )}
        />
        <FormField
          id={descriptionId}
          label="Material"
          error={errors?.description?.message}
        >
          <Input
            id={descriptionId}
            aria-invalid={Boolean(errors?.description)}
            aria-describedby={describedBy(descriptionId, {
              error: errors?.description?.message,
            })}
            {...form.register(`materials.${index}.description`)}
          />
        </FormField>
      </div>
      <div className="grid gap-4 sm:grid-cols-4">
        <Controller
          name={`materials.${index}.quantity`}
          control={form.control}
          render={({ field, fieldState }) => (
            <DecimalInput
              id={`materials-${index}-quantity`}
              label="Quantity"
              decimalPlaces={2}
              value={field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
              error={fieldState.error?.message}
            />
          )}
        />
        <FormField id={unitId} label="Unit" error={errors?.unit?.message}>
          <Input
            id={unitId}
            aria-invalid={Boolean(errors?.unit)}
            aria-describedby={describedBy(unitId, {
              error: errors?.unit?.message,
            })}
            {...form.register(`materials.${index}.unit`)}
          />
        </FormField>
        <Controller
          name={`materials.${index}.unitPrice`}
          control={form.control}
          render={({ field, fieldState }) => (
            <MoneyInput
              id={`materials-${index}-unitPrice`}
              label="Unit price"
              value={field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
              error={fieldState.error?.message}
            />
          )}
        />
        <div className="grid content-start gap-1.5">
          <p className="text-[13px] font-medium">Line total</p>
          <p
            className="flex h-10 items-center font-mono"
            aria-label={`Line ${index + 1} total`}
          >
            {peso(previewLineTotal(quantity, unitPrice))}
          </p>
        </div>
      </div>
      <FormField
        id={remarksId}
        label="Remarks"
        optional
        error={errors?.remarks?.message}
      >
        <Input
          id={remarksId}
          aria-invalid={Boolean(errors?.remarks)}
          aria-describedby={describedBy(remarksId, {
            error: errors?.remarks?.message,
          })}
          {...form.register(`materials.${index}.remarks`)}
        />
      </FormField>
    </>
  );
}
