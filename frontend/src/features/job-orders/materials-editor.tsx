'use client';

import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import type { Announcements, DragEndEvent, Modifier } from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useQuery } from '@tanstack/react-query';
import { GripVertical, Plus, Trash2 } from 'lucide-react';
import { useId } from 'react';
import type { ReactNode } from 'react';
import { Controller, useFieldArray, useWatch } from 'react-hook-form';
import type { UseFormReturn } from 'react-hook-form';
import { Combobox } from '@/components/forms/combobox';
import { DecimalInput, MoneyInput } from '@/components/forms/decimal-input';
import {
  describedBy,
  FieldError,
  FormField,
} from '@/components/forms/form-field';
import { Button } from '@/components/ui/button';
import { Empty, EmptyDescription, EmptyHeader } from '@/components/ui/empty';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { allOptions, partsKey, units } from '@/features/spare-parts/api';
import type { SparePart } from '@/features/spare-parts/api';
import { formatMoney } from '@/lib/formatters';
import { cn } from '@/lib/utils';
import type { JobOrderMaterial } from './api';
import type { JobOrderFormValues } from './schemas';
import {
  orderCostIssue,
  pricedMaterials,
  previewLineTotal,
  previewOrderTotals,
} from './totals';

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
const SCREEN_READER_INSTRUCTIONS = {
  draggable:
    'To move a line, press Space, then use the up and down arrow keys. Press Space again to drop it, or Escape to cancel.',
};

const peso = (amount: string | null) =>
  amount ? formatMoney({ amount, currency: 'PHP' }) : '—';

// Lines only move up and down, so keep the dragged line in its column.
const verticalOnly: Modifier = ({ transform }) => ({ ...transform, x: 0 });

/**
 * §4.10 MaterialsEditor: rows of an optional part picker or a description,
 * quantity, unit, unit price, and remarks, reordered by dragging a line's
 * handle (ADR-0007). Picking a part fills the name, unit, and last price.
 * Line totals and the order totals update as you type; the server's figures
 * are the record.
 */
export function useMaterialParts() {
  return useQuery({
    queryKey: [...partsKey, 'picker'],
    queryFn: ({ signal }) =>
      allOptions<SparePart>('/spare-parts', { isActive: 'true' }, signal),
    retry: false,
    staleTime: 60_000,
  });
}

export function MaterialsEditor({
  form,
  saved,
  parts,
}: {
  form: Form;
  saved?: JobOrderMaterial[];
  parts: ReturnType<typeof useMaterialParts>;
}) {
  const lines = useFieldArray({ control: form.control, name: 'materials' });
  const [materials, otherCost] = useWatch({
    control: form.control,
    name: ['materials', 'otherCost'],
  });
  const effective = pricedMaterials(materials, saved, parts.data);
  const issue = orderCostIssue(effective, otherCost);
  const error = form.formState.errors.materials?.message ?? issue.error;
  const partOptions = (parts.data ?? []).map((part) => ({
    value: part.id,
    label: `${part.code} · ${part.name}`,
  }));
  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  const dndId = useId();
  const ids = lines.fields.map((line) => line.id);
  const lineNumber = (id: string | number) => ids.indexOf(String(id)) + 1;
  const announcements: Announcements = {
    onDragStart: ({ active }) => `Picked up line ${lineNumber(active.id)}.`,
    onDragOver: ({ active, over }) =>
      over
        ? `Line ${lineNumber(active.id)} is over position ${lineNumber(over.id)}.`
        : `Line ${lineNumber(active.id)} is no longer over a position.`,
    onDragEnd: ({ active, over }) =>
      over
        ? `Line ${lineNumber(active.id)} moved to position ${lineNumber(over.id)}.`
        : `Line ${lineNumber(active.id)} was dropped in place.`,
    onDragCancel: ({ active }) =>
      `Moving line ${lineNumber(active.id)} was cancelled.`,
  };

  function dropLine({ active, over }: DragEndEvent): void {
    if (!over || active.id === over.id) return;
    lines.move(lineNumber(active.id) - 1, lineNumber(over.id) - 1);
  }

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
    <div
      className="space-y-4"
      id="job-order-materials-section"
      tabIndex={-1}
      aria-label="Materials and cost"
      aria-describedby={error ? 'materials-cost-error' : undefined}
    >
      <FieldError id="materials-cost-error" message={error} />
      {!error && issue.warning && (
        <p role="status" className="text-sm">
          {issue.warning}
        </p>
      )}
      <DndContext
        id={dndId}
        sensors={sensors}
        collisionDetection={closestCenter}
        modifiers={[verticalOnly]}
        onDragEnd={dropLine}
        accessibility={{
          announcements,
          screenReaderInstructions: SCREEN_READER_INSTRUCTIONS,
        }}
      >
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          <ol className="divide-y rounded-[10px] border">
            {lines.fields.length === 0 && (
              <li>
                <Empty className="p-6 md:p-6">
                  <EmptyHeader>
                    <EmptyDescription>No materials yet.</EmptyDescription>
                  </EmptyHeader>
                </Empty>
              </li>
            )}
            {lines.fields.map((line, index) => (
              <SortableLine
                key={line.id}
                id={line.id}
                index={index}
                canDrag={lines.fields.length > 1}
                onRemove={() => lines.remove(index)}
              >
                <MaterialFields
                  form={form}
                  index={index}
                  partOptions={partOptions}
                  isLoadingParts={parts.isPending}
                  pricedLine={effective[index]}
                  onPickPart={(id) => pickPart(index, id)}
                />
              </SortableLine>
            ))}
          </ol>
        </SortableContext>
      </DndContext>
      <Button
        type="button"
        variant="outline"
        disabled={lines.fields.length >= MAX_LINES}
        onClick={() => lines.append(EMPTY_LINE)}
        data-tour="job-order-materials"
      >
        <Plus aria-hidden /> Add material
      </Button>
      <CostSummary
        form={form}
        totals={previewOrderTotals(effective, otherCost)}
      />
    </div>
  );
}

/** One material line: drag handle and number, its fields, then Remove. */
function SortableLine({
  id,
  index,
  canDrag,
  onRemove,
  children,
}: {
  id: string;
  index: number;
  canDrag: boolean;
  onRemove: () => void;
  children: ReactNode;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id, disabled: !canDrag });
  const number = index + 1;
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        'bg-card first:rounded-t-[10px] last:rounded-b-[10px]',
        isDragging && 'relative z-10 rounded-[10px] shadow-overlay',
      )}
    >
      <fieldset
        aria-label={`Material line ${number}`}
        className="grid grid-cols-[auto_minmax(0,1fr)_auto] gap-x-3 py-4 pr-3 pl-2"
      >
        <div className="flex flex-col items-center gap-1 pt-6">
          <Button
            ref={setActivatorNodeRef}
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={`Reorder line ${number}`}
            disabled={!canDrag}
            className="cursor-grab touch-none text-muted-foreground active:cursor-grabbing"
            {...attributes}
            {...listeners}
          >
            <GripVertical aria-hidden />
          </Button>
          <span
            aria-hidden
            className="font-mono text-xs text-subtle-foreground tabular-nums"
          >
            {number}
          </span>
        </div>
        <div className="grid min-w-0 gap-4">{children}</div>
        <div className="pt-6">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={`Remove line ${number}`}
            onClick={onRemove}
          >
            <Trash2 aria-hidden />
          </Button>
        </div>
      </fieldset>
    </li>
  );
}

/** Other cost next to the live materials cost and total (§4.10). */
function CostSummary({
  form,
  totals,
}: {
  form: Form;
  totals: ReturnType<typeof previewOrderTotals>;
}) {
  return (
    <>
      <Separator className="my-6" />
      <div className="grid gap-4 sm:grid-cols-3">
        <Controller
          name="otherCost"
          control={form.control}
          render={({ field, fieldState }) => (
            <MoneyInput
              id="otherCost"
              label="Other cost"
              optional
              placeholder="0.00"
              value={field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
              error={fieldState.error?.message}
            />
          )}
        />
        <dl
          aria-label="Totals"
          className="grid gap-4 sm:col-span-2 sm:grid-cols-2"
        >
          <ReadOnlyValue label="Materials cost">
            {peso(totals.materialsCost)}
          </ReadOnlyValue>
          <ReadOnlyValue label="Total" isEmphasized>
            {peso(totals.totalCost)}
          </ReadOnlyValue>
        </dl>
      </div>
    </>
  );
}

function ReadOnlyValue({
  label,
  isEmphasized = false,
  children,
}: {
  label: string;
  isEmphasized?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="grid content-start gap-1.5">
      <dt className="text-[13px] font-medium">{label}</dt>
      <dd
        className={cn(
          'flex h-10 items-center font-mono tabular-nums',
          isEmphasized && 'text-base font-semibold',
        )}
      >
        {children}
      </dd>
    </div>
  );
}

function MaterialFields({
  form,
  index,
  partOptions,
  isLoadingParts,
  onPickPart,
  pricedLine,
}: {
  form: Form;
  index: number;
  partOptions: { value: string; label: string }[];
  isLoadingParts: boolean;
  onPickPart: (id: string) => void;
  pricedLine?: { quantity: string; unitPrice: string };
}) {
  const errors = form.formState.errors.materials?.[index];
  const descriptionId = `materials-${index}-description`;
  const unitId = `materials-${index}-unit`;
  const remarksId = `materials-${index}-remarks`;
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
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
          hint="Use 200 characters or fewer."
          error={errors?.description?.message}
        >
          <Input
            id={descriptionId}
            placeholder="Brake pads, front"
            aria-invalid={Boolean(errors?.description)}
            aria-describedby={describedBy(descriptionId, {
              error: errors?.description?.message,
              hint: errors?.description
                ? undefined
                : 'Use 200 characters or fewer.',
            })}
            {...form.register(`materials.${index}.description`)}
          />
        </FormField>
        <FormField
          id={remarksId}
          label="Remarks"
          hint="Use 500 characters or fewer."
          optional
          error={errors?.remarks?.message}
          className="sm:col-span-2 lg:col-span-1"
        >
          <Input
            id={remarksId}
            placeholder="Bought from the Calapan supplier"
            aria-invalid={Boolean(errors?.remarks)}
            aria-describedby={describedBy(remarksId, {
              error: errors?.remarks?.message,
              hint: errors?.remarks
                ? undefined
                : 'Use 500 characters or fewer.',
            })}
            {...form.register(`materials.${index}.remarks`)}
          />
        </FormField>
      </div>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Controller
          name={`materials.${index}.quantity`}
          control={form.control}
          render={({ field, fieldState }) => (
            <DecimalInput
              id={`materials-${index}-quantity`}
              label="Quantity"
              decimalPlaces={2}
              placeholder="1"
              value={field.value}
              onChange={field.onChange}
              onBlur={field.onBlur}
              error={fieldState.error?.message}
            />
          )}
        />
        <FormField
          id={unitId}
          label="Unit"
          hint="Use 20 characters or fewer."
          error={errors?.unit?.message}
        >
          <Input
            id={unitId}
            placeholder="set"
            aria-invalid={Boolean(errors?.unit)}
            aria-describedby={describedBy(unitId, {
              error: errors?.unit?.message,
              hint: errors?.unit ? undefined : 'Use 20 characters or fewer.',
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
              placeholder="0.00"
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
            className="flex h-10 items-center font-mono tabular-nums"
            aria-label={`Line ${index + 1} total`}
          >
            {peso(
              pricedLine
                ? previewLineTotal(pricedLine.quantity, pricedLine.unitPrice)
                : null,
            )}
          </p>
        </div>
      </div>
    </>
  );
}
