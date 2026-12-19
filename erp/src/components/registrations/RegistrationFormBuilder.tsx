import { useEffect, useState } from "react";
import { Eye, EyeOff, Info, Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FormCanvas } from "@/components/formbuilder/FormCanvas";
import { RegistrationFields } from "@/components/registrations/RegistrationFields";
import { useToast } from "@/hooks/use-toast";
import { eventRegistrations, type AdminRegistrationForm, type ApplicationQuestionField, type RegistrationPage } from "@/lib/api";
import { REGISTRATION_HIDDEN_TYPES } from "@/lib/registrationForm";

/**
 * The shared builder adds choice options as { label, value } objects; this
 * form stores plain option text, so flatten them as the admin edits.
 */
function normalizePages(pages: RegistrationPage[]): RegistrationPage[] {
  return pages.map((page) => ({
    ...page,
    fields: (page.fields || []).map((field) => (
      Array.isArray(field.options) && field.options.some((o) => typeof o === "object" && o !== null)
        ? {
          ...field,
          options: field.options.map((o) => (typeof o === "object" && o !== null
            ? String((o as { label?: string; value?: string }).label ?? (o as { value?: string }).value ?? "")
            : o)),
        }
        : field
    )),
  }));
}

const initialPages = (form: AdminRegistrationForm): RegistrationPage[] =>
  form.pages?.length ? normalizePages(form.pages) : [{ id: 1, title: "Registration", fields: [] }];

interface Props {
  form: AdminRegistrationForm;
  canWrite: boolean;
  onSaved: (form: AdminRegistrationForm, questions: ApplicationQuestionField[]) => void;
  onDirtyChange?: (dirty: boolean) => void;
}

/** The registration form's own questions (name and mobile are always asked, above these). */
export function RegistrationFormBuilder({ form, canWrite, onSaved, onDirtyChange }: Props) {
  const { toast } = useToast();
  const [pages, setPages] = useState<RegistrationPage[]>(() => initialPages(form));
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState(true);
  const [answers, setAnswers] = useState<Record<string, unknown>>({});

  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);

  const update = (next: RegistrationPage[]) => {
    setPages(normalizePages(next));
    setDirty(true);
  };

  const save = async () => {
    setSaving(true);
    try {
      const res = await eventRegistrations.updateForm(form._id, { pages });
      if (res.data) {
        setPages(initialPages(res.data.form));
        onSaved(res.data.form, res.data.questions);
      }
      setDirty(false);
      toast({ title: "Form saved", description: "The website shows the new questions right away." });
    } catch (e) {
      toast({ title: "Could not save the form", description: e instanceof Error ? e.message : undefined, variant: "destructive" });
    } finally {
      setSaving(false);
    }
  };

  const questionCount = pages.reduce((n, p) => n + p.fields.filter((f) => !["title", "html"].includes(f.type)).length, 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <Badge variant="outline">{questionCount} question{questionCount === 1 ? "" : "s"}</Badge>
          {dirty && <Badge variant="destructive">Unsaved changes</Badge>}
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setPreview((v) => !v)}>
            {preview ? <EyeOff className="mr-2 h-4 w-4" /> : <Eye className="mr-2 h-4 w-4" />}
            {preview ? "Hide preview" : "Show preview"}
          </Button>
          {canWrite && (
            <Button onClick={save} disabled={saving || !dirty}>
              {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}Save form
            </Button>
          )}
        </div>
      </div>

      <div className="flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-900">
        <Info className="mt-0.5 h-4 w-4 shrink-0" />
        <p>
          Every form starts with <strong>Name</strong> and <strong>Mobile number</strong> (and Email, as set in Settings) — don't add them again.
          Use Conditional Logic on a question to show it only for some answers. Changing questions later keeps earlier answers, but a removed question no longer shows in the list or export.
        </p>
      </div>

      <div className={preview ? "grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]" : ""}>
        <div className={canWrite ? "" : "pointer-events-none opacity-70"}>
          <FormCanvas
            pages={pages as never}
            onUpdatePages={(next) => update(next as unknown as RegistrationPage[])}
            onAddField={(pageId, field) => update(pages.map((p) => (p.id === pageId ? { ...p, fields: [...p.fields, field as never] } : p)))}
            hiddenTypes={REGISTRATION_HIDDEN_TYPES}
          />
        </div>

        {preview && (
          <Card className="h-fit xl:sticky xl:top-4">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Preview</CardTitle>
              <p className="text-xs text-muted-foreground">Try it: conditional questions appear as you answer. Nothing here is saved.</p>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5"><Label className="text-sm">Full name<span className="ml-0.5 text-destructive">*</span></Label><Input disabled placeholder="Your name" className="h-11" /></div>
                <div className="space-y-1.5"><Label className="text-sm">Mobile number<span className="ml-0.5 text-destructive">*</span></Label><Input disabled placeholder="10-digit mobile" className="h-11" /></div>
              </div>
              <RegistrationFields
                pages={pages}
                answers={answers}
                onChange={(key, value) => setAnswers((a) => ({ ...a, [key]: value }))}
              />
              {Object.keys(answers).length > 0 && (
                <Button variant="ghost" size="sm" onClick={() => setAnswers({})}>Clear answers</Button>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
