import { useMemo } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import type { RegistrationField, RegistrationPage } from "@/lib/api";
import { fieldOptions, fieldsById, isFieldVisible, isMultiField } from "@/lib/registrationForm";

const INPUT_TYPES: Record<string, string> = {
  text: "text", email: "email", phone: "tel", url: "url", time: "time", number: "number", date: "date",
};

interface FieldProps {
  field: RegistrationField;
  value: unknown;
  error?: string;
  disabled?: boolean;
  onChange: (value: unknown) => void;
}

function RequiredMark({ show }: { show: boolean }) {
  return show ? <span className="ml-0.5 text-destructive">*</span> : null;
}

function Question({ field, value, error, disabled, onChange }: FieldProps) {
  const id = `reg_field_${field.id}`;
  const options = fieldOptions(field);
  const invalid = error ? "border-destructive focus-visible:ring-destructive/30" : "";

  if (field.type === "title") {
    return (
      <div className="pt-2">
        <h3 className="text-base font-semibold">{field.label}</h3>
        {field.helpText && <p className="mt-1 text-sm text-muted-foreground">{field.helpText}</p>}
      </div>
    );
  }
  if (field.type === "html") {
    return <p className="whitespace-pre-line text-sm text-muted-foreground">{field.helpText || field.label}</p>;
  }

  // Single tick box: the label sits beside it
  if (field.type === "checkbox" && !isMultiField(field)) {
    return (
      <div className="space-y-1">
        <div className="flex items-start gap-2.5">
          <Checkbox id={id} disabled={disabled} checked={value === true} onCheckedChange={(v) => onChange(v === true)} className="mt-0.5" />
          <Label htmlFor={id} className="cursor-pointer text-sm font-medium leading-snug">
            {field.label}<RequiredMark show={field.required} />
          </Label>
        </div>
        {field.helpText && <p className="pl-6 text-xs text-muted-foreground">{field.helpText}</p>}
        {error && <p data-reg-error="true" className="pl-6 text-xs font-medium text-destructive">{error}</p>}
      </div>
    );
  }

  let control: React.ReactNode = null;
  if (isMultiField(field)) {
    const selected = Array.isArray(value) ? (value as string[]) : [];
    control = (
      <div className="grid gap-2 sm:grid-cols-2">
        {options.map((opt) => (
          <label key={opt} className="flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2.5 text-sm transition-colors hover:bg-muted/50">
            <Checkbox
              disabled={disabled}
              checked={selected.includes(opt)}
              onCheckedChange={(checked) => onChange(checked ? [...selected, opt] : selected.filter((s) => s !== opt))}
            />
            {opt}
          </label>
        ))}
      </div>
    );
  } else if (field.type === "radio" || field.type === "yesno") {
    control = (
      <div className={cn("grid gap-2", field.type === "yesno" ? "grid-cols-2 sm:max-w-xs" : "sm:grid-cols-2")}>
        {options.map((opt) => (
          <label
            key={opt}
            className={cn(
              "flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2.5 text-sm transition-colors hover:bg-muted/50",
              value === opt && "border-primary bg-primary/5",
            )}
          >
            <input
              type="radio"
              name={id}
              value={opt}
              disabled={disabled}
              checked={value === opt}
              onChange={() => onChange(opt)}
              className="accent-[hsl(var(--primary))]"
            />
            {opt}
          </label>
        ))}
      </div>
    );
  } else if (field.type === "select" || field.type === "dropdown") {
    control = (
      <Select value={typeof value === "string" ? value : ""} onValueChange={onChange} disabled={disabled}>
        <SelectTrigger id={id} className={cn("h-11", invalid)}>
          <SelectValue placeholder={field.placeholder || "Choose…"} />
        </SelectTrigger>
        <SelectContent>
          {options.map((opt) => <SelectItem key={opt} value={opt}>{opt}</SelectItem>)}
        </SelectContent>
      </Select>
    );
  } else if (field.type === "textarea") {
    control = (
      <Textarea
        id={id}
        rows={4}
        disabled={disabled}
        value={typeof value === "string" ? value : ""}
        placeholder={field.placeholder}
        maxLength={field.validation?.maxLength || 3000}
        onChange={(e) => onChange(e.target.value)}
        className={invalid}
      />
    );
  } else {
    control = (
      <Input
        id={id}
        type={INPUT_TYPES[field.type] || "text"}
        inputMode={field.type === "phone" ? "tel" : field.type === "number" ? "decimal" : undefined}
        disabled={disabled}
        value={value === undefined || value === null ? "" : String(value)}
        placeholder={field.placeholder}
        min={field.validation?.min}
        max={field.validation?.max}
        maxLength={field.type === "number" ? undefined : field.validation?.maxLength || 500}
        onChange={(e) => onChange(e.target.value)}
        className={cn("h-11", invalid)}
      />
    );
  }

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-sm font-medium">
        {field.label}<RequiredMark show={field.required} />
      </Label>
      {field.helpText && <p className="text-xs text-muted-foreground">{field.helpText}</p>}
      {control}
      {error && <p data-reg-error="true" className="text-xs font-medium text-destructive">{error}</p>}
    </div>
  );
}

interface RegistrationFieldsProps {
  pages: RegistrationPage[];
  answers: Record<string, unknown>;
  errors?: Record<string, string>;
  disabled?: boolean;
  onChange: (key: string, value: unknown) => void;
}

/**
 * The questions of an event registration form, live: conditional questions
 * appear and disappear as answers change. Pages are shown one after another
 * as sections (registration forms are short), titled when there are several.
 */
export function RegistrationFields({ pages, answers, errors = {}, disabled, onChange }: RegistrationFieldsProps) {
  const byId = useMemo(() => fieldsById(pages), [pages]);
  const showTitles = pages.filter((p) => (p.fields || []).some((f) => f.enabled !== false)).length > 1;

  return (
    <div className="space-y-8">
      {pages.map((page) => {
        const visible = (page.fields || []).filter((f) => isFieldVisible(f, answers, byId));
        if (visible.length === 0) return null;
        return (
          <section key={page.id} className="space-y-5">
            {showTitles && (
              <div className="border-b pb-2">
                <h3 className="text-base font-semibold">{page.title}</h3>
                {page.description && <p className="mt-0.5 text-sm text-muted-foreground">{page.description}</p>}
              </div>
            )}
            {visible.map((field) => (
              <Question
                key={field.id}
                field={field}
                value={answers[`field_${field.id}`]}
                error={errors[`field_${field.id}`]}
                disabled={disabled}
                onChange={(v) => onChange(`field_${field.id}`, v)}
              />
            ))}
          </section>
        );
      })}
    </div>
  );
}
