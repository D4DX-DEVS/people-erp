import React, { useState } from 'react';
import ReactDOM from 'react-dom';
import { Undo2, PauseCircle, PlayCircle, XCircle, Loader2, AlertTriangle, X } from 'lucide-react';
import { Button } from '../ui/button';
import { Textarea } from '../ui/textarea';
import { Label } from '../ui/label';
import { applications as applicationsApi } from '../../lib/api';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/useAuth';

/** Admin roles that may undo, hold and release (the server checks scope and hierarchy) */
const WORKFLOW_ROLES = ['super_admin', 'state_admin', 'district_admin', 'area_admin', 'area_president', 'unit_admin', 'project_coordinator', 'scheme_coordinator'];
const HOLDABLE = ['pending', 'under_review', 'field_verification', 'interview_scheduled', 'interview_completed', 'pending_committee_approval', 'approved'];
const APPROVED_FAMILY = ['approved', 'disbursed', 'completed'];

export const formatWorkflowStatus = (status?: string) =>
  status ? status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()) : '—';

interface UndoInfo {
  canUndo: boolean;
  reason?: string | null;
  canWithdrawReject: boolean;
  withdrawReason?: string | null;
  entry?: {
    summary: string;
    changedAt: string;
    changedBy?: { name: string } | null;
    changedByRole?: string | null;
    restoresStatus?: string;
    restoresStage?: string;
    note?: string | null;
  };
  paymentsToCancel?: { kind: string; amount: number; status: string }[];
  paymentsToReinstate?: number;
}

type Mode = 'undo' | 'reject' | 'hold' | 'release';

interface Props {
  application: any;
  onChanged: () => void;
}

/**
 * Undo last workflow change / Withdraw & reject / Hold / Release hold.
 * Rendered in the application detail modal footer for every admin role.
 */
export const ApplicationWorkflowActions: React.FC<Props> = ({ application, onChanged }) => {
  const { toast } = useToast();
  const { user } = useAuth();
  const [mode, setMode] = useState<Mode | null>(null);
  const [undoInfo, setUndoInfo] = useState<UndoInfo | null>(null);
  const [loadingInfo, setLoadingInfo] = useState(false);
  const [text, setText] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const role = user?.role || '';
  if (!application || (!WORKFLOW_ROLES.includes(role) && !(user as any)?.isSuperAdmin)) return null;

  const status: string = application.status;
  const isOnHold = status === 'on_hold';
  const canHold = HOLDABLE.includes(status);
  const hasHistory = (application.workflowHistory || []).some((e: any) => !e.undone);
  const canWithdraw = !['rejected', 'cancelled', 'draft'].includes(status);

  const open = async (next: Mode) => {
    setText('');
    setMode(next);
    if (next === 'undo' || next === 'reject') {
      setLoadingInfo(true);
      setUndoInfo(null);
      try {
        const res: any = await applicationsApi.getUndoInfo(application._id);
        setUndoInfo(res?.data || null);
      } catch (error: any) {
        setUndoInfo({ canUndo: false, canWithdrawReject: false, reason: error?.message || 'Could not load undo details' });
      } finally {
        setLoadingInfo(false);
      }
    }
  };

  const close = () => {
    if (submitting) return;
    setMode(null);
    setText('');
  };

  const submit = async () => {
    if (!mode) return;
    const value = text.trim();
    if (mode !== 'release' && !value) {
      toast({ title: 'Reason required', description: 'Please write a reason.', variant: 'destructive' });
      return;
    }
    setSubmitting(true);
    try {
      let res: any;
      if (mode === 'undo') res = await applicationsApi.undo(application._id, { reason: value, mode: 'revert' });
      else if (mode === 'reject') res = await applicationsApi.undo(application._id, { reason: value, mode: 'reject' });
      else if (mode === 'hold') res = await applicationsApi.hold(application._id, { reason: value });
      else res = await applicationsApi.releaseHold(application._id, { notes: value });
      toast({ title: 'Done', description: res?.message || 'Application updated' });
      setMode(null);
      setText('');
      onChanged();
    } catch (error: any) {
      toast({ title: 'Could not update the application', description: error?.message || 'Please try again', variant: 'destructive' });
    } finally {
      setSubmitting(false);
    }
  };

  const titles: Record<Mode, string> = {
    undo: 'Undo last action',
    reject: APPROVED_FAMILY.includes(status) ? 'Withdraw approval & reject' : 'Withdraw & reject',
    hold: 'Put application on hold',
    release: 'Release hold'
  };
  const blocked =
    (mode === 'undo' && (loadingInfo || !undoInfo?.canUndo)) ||
    (mode === 'reject' && (loadingInfo || !undoInfo?.canWithdrawReject));
  const paymentsToCancel = undoInfo?.paymentsToCancel || [];

  const dialog = mode && ReactDOM.createPortal(
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-black/40 p-4" onClick={close}>
      <div className="w-full max-w-lg rounded-lg bg-background shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b px-5 py-4">
          <h3 className="text-lg font-semibold">{titles[mode]}</h3>
          <Button variant="ghost" size="icon" onClick={close} disabled={submitting}>
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="space-y-4 px-5 py-4 text-sm">
          {(mode === 'undo' || mode === 'reject') && loadingInfo && (
            <div className="flex items-center gap-2 text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Checking what can be undone…
            </div>
          )}

          {mode === 'undo' && undoInfo && !loadingInfo && (
            <>
              {undoInfo.entry && (
                <div className="rounded-md border bg-muted/40 p-3 space-y-1">
                  <p className="font-medium">{undoInfo.entry.summary}</p>
                  <p className="text-xs text-muted-foreground">
                    {new Date(undoInfo.entry.changedAt).toLocaleString()}
                    {undoInfo.entry.changedBy?.name ? ` · by ${undoInfo.entry.changedBy.name}` : ''}
                    {undoInfo.entry.changedByRole ? ` (${formatWorkflowStatus(undoInfo.entry.changedByRole)})` : ''}
                  </p>
                  {undoInfo.canUndo && (
                    <p className="pt-1">
                      Goes back to <span className="font-semibold">{formatWorkflowStatus(undoInfo.entry.restoresStatus)}</span>
                      {undoInfo.entry.restoresStage ? <> · stage <span className="font-semibold">{undoInfo.entry.restoresStage}</span></> : null}
                    </p>
                  )}
                </div>
              )}
              {paymentsToCancel.length > 0 && undoInfo.canUndo && (
                <p className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-amber-900">
                  <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" />
                  {paymentsToCancel.length} unpaid payment record(s) of ₹
                  {paymentsToCancel.reduce((s, p) => s + (p.amount || 0), 0).toLocaleString('en-IN')} created by the approval will be cancelled.
                </p>
              )}
              {!!undoInfo.paymentsToReinstate && undoInfo.canUndo && (
                <p className="rounded-md border border-blue-200 bg-blue-50 p-3 text-blue-900">
                  {undoInfo.paymentsToReinstate} payment record(s) cancelled by that step will be restored.
                </p>
              )}
              {!undoInfo.canUndo && (
                <p className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-destructive">
                  <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" />
                  {undoInfo.reason || 'This step cannot be undone.'}
                </p>
              )}
            </>
          )}

          {mode === 'reject' && undoInfo && !loadingInfo && (
            undoInfo.canWithdrawReject ? (
              <p className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-destructive">
                The application ({formatWorkflowStatus(status)}) will be rejected and the applicant notified.
                {APPROVED_FAMILY.includes(status) ? ' Unpaid payment records will be cancelled. If money has already been paid out, this is refused.' : ''}
                {' '}You can undo this afterwards if it was a mistake.
              </p>
            ) : (
              <p className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-destructive">
                <AlertTriangle className="mt-0.5 h-4 w-4 flex-shrink-0" />
                {undoInfo.withdrawReason || undoInfo.reason || 'You cannot reject this application.'}
              </p>
            )
          )}

          {mode === 'hold' && (
            <p className="text-muted-foreground">
              The application stops at <span className="font-medium text-foreground">{formatWorkflowStatus(status)}</span>
              {application.currentStage ? ` / ${application.currentStage}` : ''} until it is released. It is listed under Applications → On Hold.
            </p>
          )}

          {mode === 'release' && (
            <p className="text-muted-foreground">
              The application goes back to{' '}
              <span className="font-medium text-foreground">{formatWorkflowStatus(application.hold?.previousStatus || 'under_review')}</span>.
            </p>
          )}

          {!blocked && (
            <div className="space-y-2">
              <Label>
                {mode === 'release' ? 'Notes (optional)' : mode === 'hold' ? 'Reason for hold' : 'Reason'}
                {mode !== 'release' && <span className="text-destructive"> *</span>}
              </Label>
              <Textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={3}
                autoFocus
                placeholder={
                  mode === 'hold' ? 'e.g. Waiting for income certificate from the applicant'
                    : mode === 'release' ? 'e.g. Certificate received'
                    : mode === 'reject' ? 'Why is the application being rejected? The applicant may see this.'
                    : 'Why is this being undone?'
                }
              />
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t px-5 py-3">
          <Button variant="outline" onClick={close} disabled={submitting}>Cancel</Button>
          {!blocked && (
            <Button
              onClick={submit}
              disabled={submitting || (mode !== 'release' && !text.trim())}
              variant={mode === 'reject' ? 'destructive' : 'default'}
              className={mode === 'hold' ? 'bg-amber-600 hover:bg-amber-700' : undefined}
            >
              {submitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {mode === 'undo' ? 'Undo' : mode === 'reject' ? 'Reject application' : mode === 'hold' ? 'Put on hold' : 'Release'}
            </Button>
          )}
        </div>
      </div>
    </div>,
    document.body
  );

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {hasHistory && (
          <Button variant="outline" onClick={() => open('undo')}>
            <Undo2 className="mr-2 h-4 w-4" />
            Undo last action
          </Button>
        )}
        {canWithdraw && APPROVED_FAMILY.includes(status) && (
          <Button variant="outline" className="border-destructive/40 text-destructive hover:bg-destructive/5" onClick={() => open('reject')}>
            <XCircle className="mr-2 h-4 w-4" />
            Withdraw approval &amp; reject
          </Button>
        )}
        {isOnHold ? (
          <Button className="bg-amber-600 hover:bg-amber-700" onClick={() => open('release')}>
            <PlayCircle className="mr-2 h-4 w-4" />
            Release hold
          </Button>
        ) : canHold && (
          <Button variant="outline" className="border-amber-300 text-amber-700 hover:bg-amber-50" onClick={() => open('hold')}>
            <PauseCircle className="mr-2 h-4 w-4" />
            Hold
          </Button>
        )}
      </div>
      {dialog}
    </>
  );
};

/** Banner shown at the top of an application that is on hold */
export const ApplicationHoldBanner: React.FC<{ application: any }> = ({ application }) => {
  if (application?.status !== 'on_hold' || !application.hold?.reason) return null;
  const hold = application.hold;
  return (
    <div className="flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4">
      <PauseCircle className="mt-0.5 h-5 w-5 flex-shrink-0 text-amber-600" />
      <div className="space-y-1 text-sm">
        <p className="font-semibold text-amber-900">On hold</p>
        <p className="text-amber-900 whitespace-pre-wrap">{hold.reason}</p>
        <p className="text-xs text-amber-800">
          {hold.heldBy?.name ? `By ${hold.heldBy.name}` : 'Held'}
          {hold.heldByRole ? ` (${formatWorkflowStatus(hold.heldByRole)})` : ''}
          {hold.heldAt ? ` · ${new Date(hold.heldAt).toLocaleString()}` : ''}
          {hold.previousStatus ? ` · was ${formatWorkflowStatus(hold.previousStatus)}` : ''}
        </p>
      </div>
    </div>
  );
};
