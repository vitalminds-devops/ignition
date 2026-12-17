import { describedBy, FormField } from '@/components/forms/form-field';
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  InputGroupText,
} from '@/components/ui/input-group';

/** The `NNNN` of `JO-{YYYY}-{NNNN}`; the year comes from the date requested (BR-19). */
export function JoNumberInput({
  id,
  year,
  value,
  onChange,
  error,
  hint,
  optional,
  placeholder,
}: {
  id: string;
  year: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
  hint?: string;
  optional?: boolean;
  placeholder?: string;
}) {
  return (
    <FormField
      id={id}
      label="JO number"
      optional={optional}
      hint={hint}
      error={error}
    >
      <InputGroup>
        <InputGroupAddon>
          <InputGroupText className="font-mono">{`JO-${year}-`}</InputGroupText>
        </InputGroupAddon>
        <InputGroupInput
          id={id}
          inputMode="numeric"
          maxLength={4}
          className="font-mono"
          placeholder={placeholder}
          value={value}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy(id, { hint, error })}
          onChange={(event) => onChange(event.target.value)}
        />
      </InputGroup>
    </FormField>
  );
}
