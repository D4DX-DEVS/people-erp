import React, { useState, useEffect, useRef } from 'react';
import ReactDOM from 'react-dom';
import { X, FileText, Calendar, User, MapPin, IndianRupee, Download, Eye, CheckCircle, XCircle, Loader2, Plus, Trash2, AlertTriangle, AlertCircle, CheckCircle2, Repeat, MessageSquare, Upload, RotateCcw, ArrowRightLeft, Pencil, Check, Paperclip } from 'lucide-react';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Separator } from '../ui/separator';
import { Textarea } from '../ui/textarea';
import { Label } from '../ui/label';
import { Input } from '../ui/input';
import VoiceToTextButton from '../ui/VoiceToTextButton';
import { Checkbox } from '../ui/checkbox';
import { ProfilePhotoBox, photoSrc, profilePhotoFields } from '../formbuilder/ProfilePhotoBox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { applications as applicationsApi, interviews, locations as locationsApi } from '../../lib/api';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/useAuth';
import { canTransferApplication } from '@/utils/transferEligibility';
import { TransferApplicationModal } from './TransferApplicationModal';
import { ApplicationEditModal } from './ApplicationEditModal';
import { computeTableTotals, formatTotal, getActiveTotals } from '@/lib/tableTotals';
import { applyAutoSums } from '@/lib/autoSum';
import { ApplicationWorkflowActions, ApplicationHoldBanner } from '../applications/ApplicationWorkflowActions';

// Button that auto-syncs application top-level status based on current stage states
const SyncStatusButton: React.FC<{ applicationId: string; onSynced: () => void }> = ({ applicationId, onSynced }) => {
  const { toast } = useToast();
  const [syncing, setSyncing] = useState(false);
  const handleSync = async () => {
    setSyncing(true);
    try {
      const res = await applicationsApi.syncStatus(applicationId);
      toast({ title: 'Status Synced', description: (res as any)?.message || 'Status updated' });
      onSynced();
    } catch (err: any) {
      toast({ title: 'Error', description: err.message || 'Failed to sync status', variant: 'destructive' });
    } finally {
      setSyncing(false);
    }
  };
  return (
    <Button size="sm" variant="outline" onClick={handleSync} disabled={syncing} className="h-6 text-[11px] px-2 border-orange-300 text-orange-700 hover:bg-orange-50">
      {syncing ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : <RotateCcw className="h-3 w-3 mr-1" />}
      Sync Status
    </Button>
  );
};

// Admin hierarchy. Higher level = wider authority; area_admin and area_president
// sit on the same rung.
const ROLE_LEVELS: Record<string, number> = {
  unit_admin: 1,
  area_president: 2,
  area_admin: 2,
  district_admin: 3,
  scheme_coordinator: 3,
  project_coordinator: 3,
  state_admin: 4,
  super_admin: 5
};

const ROLE_LABELS: Record<string, string> = {
  unit_admin: 'Unit Admin',
  area_president: 'Area President',
  area_admin: 'Area Admin',
  district_admin: 'District Admin',
  scheme_coordinator: 'Scheme Coordinator',
  project_coordinator: 'Project Coordinator',
  state_admin: 'State Admin',
  super_admin: 'Super Admin'
};

const formatBytes = (bytes?: number) => {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
};

// Separate component for stage item to avoid hooks in map
const StageItem: React.FC<{
  stage: any;
  applicationId: string;
  showAction: boolean;
  onUpdate: () => void;
  userRole?: string;
  userId?: string;
  isApplicationRejected?: boolean;
  isApplicationOnHold?: boolean;
}> = ({ stage, applicationId, showAction, onUpdate, userRole, userId, isApplicationRejected = false, isApplicationOnHold = false }) => {
  const { toast } = useToast();
  const [updating, setUpdating] = useState(false);
  const [showUpdateForm, setShowUpdateForm] = useState(false);
  const [stageNotes, setStageNotes] = useState('');
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [editingField, setEditingField] = useState<string | null>(null);
  const [addingComment, setAddingComment] = useState<string | null>(null);
  const [uploadingDoc, setUploadingDoc] = useState<number | null>(null);
  const fileInputRefs = useRef<Record<number, HTMLInputElement | null>>({});
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [removingAttachment, setRemovingAttachment] = useState<string | null>(null);
  const attachmentInputRef = useRef<HTMLInputElement | null>(null);
  
  const isFieldVerification = stage.name?.toLowerCase().includes('field verification') || 
                             stage.name?.toLowerCase().includes('verification');
  const isPending = stage.status === 'pending' || stage.status === 'in_progress';
  const isReverted = stage.status === 'reverted';
  const showWarning = isFieldVerification && isPending && stage.isRequired;

  // A comment box belongs to a role. An admin manages their own box plus the box
  // of every role at or below their own level, so a superior is never blocked by
  // a subordinate who has not commented yet.
  const commentFieldToRole: Record<string, string> = {
    unitAdmin: 'unit_admin',
    areaPresident: 'area_president',
    areaAdmin: 'area_admin',
    districtAdmin: 'district_admin'
  };
  const canManageCommentField = (roleKey: string) => {
    if (!userRole) return false;
    if (userRole === 'super_admin' || userRole === 'state_admin') return true;
    const userLevel = ROLE_LEVELS[userRole];
    const fieldLevel = ROLE_LEVELS[commentFieldToRole[roleKey]];
    if (!userLevel || !fieldLevel) return false;
    return fieldLevel <= userLevel;
  };

  // Stage-level role gating: a user can act on this stage only if their role is in stage.allowedRoles
  // super_admin / state_admin always allowed; if allowedRoles is empty or undefined, fall back to allowed (legacy behaviour)
  const allowedRoles: string[] = Array.isArray(stage.allowedRoles) ? stage.allowedRoles : [];
  const canActOnStage = !!userRole && (
    userRole === 'super_admin' ||
    userRole === 'state_admin' ||
    allowedRoles.length === 0 ||
    allowedRoles.includes(userRole)
  );

  // Commenting follows the hierarchy: a superior of any allowed role may comment
  // on the stage even when their own role is not listed in allowedRoles.
  const canCommentOnStage = canActOnStage || (
    !!userRole &&
    allowedRoles.some(r => (ROLE_LEVELS[r] ?? 99) < (ROLE_LEVELS[userRole] ?? 0))
  );

  const handleUpdateStage = async (newStatus: string) => {
    setUpdating(true);
    try {
      await applicationsApi.updateStage(applicationId, stage._id, {
        status: newStatus,
        notes: stageNotes
      });
      toast({
        title: "Success",
        description: `Stage "${stage.name}" updated to ${newStatus}`,
      });
      setShowUpdateForm(false);
      setStageNotes('');
      onUpdate();
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message || "Failed to update stage",
        variant: "destructive",
      });
    } finally {
      setUpdating(false);
    }
  };

  const handleAddComment = async (roleKey: string) => {
    const text = (commentDrafts[roleKey] || '').trim();
    if (!text) return;
    setAddingComment(roleKey);
    try {
      await applicationsApi.addStageComment(applicationId, stage._id, {
        comment: text,
        role: commentFieldToRole[roleKey]
      });
      toast({
        title: "Success",
        description: "Comment saved successfully",
      });
      setCommentDrafts(prev => ({ ...prev, [roleKey]: '' }));
      setEditingField(null);
      onUpdate();
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message || "Failed to save comment",
        variant: "destructive",
      });
    } finally {
      setAddingComment(null);
    }
  };

  const handleDocUpload = async (docIdx: number, file: File) => {
    setUploadingDoc(docIdx);
    try {
      await applicationsApi.uploadStageDocument(applicationId, stage._id, docIdx, file);
      toast({
        title: "Success",
        description: "Document uploaded successfully",
      });
      onUpdate();
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message || "Failed to upload document",
        variant: "destructive",
      });
    } finally {
      setUploadingDoc(null);
    }
  };
  
  const handleAttachmentUpload = async (file: File) => {
    setUploadingAttachment(true);
    try {
      await applicationsApi.uploadStageAttachment(applicationId, stage._id, file);
      toast({
        title: "Success",
        description: `${file.name} attached to "${stage.name}"`,
      });
      onUpdate();
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message || "Failed to attach file",
        variant: "destructive",
      });
    } finally {
      setUploadingAttachment(false);
    }
  };

  const handleAttachmentDelete = async (attachmentId: string) => {
    setRemovingAttachment(attachmentId);
    try {
      await applicationsApi.deleteStageAttachment(applicationId, stage._id, attachmentId);
      toast({
        title: "Removed",
        description: "Attachment removed",
      });
      onUpdate();
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message || "Failed to remove attachment",
        variant: "destructive",
      });
    } finally {
      setRemovingAttachment(null);
    }
  };

  // Comment config helpers
  const commentConfig = stage.commentConfig || {};
  const comments = stage.comments || {};
  const hasAnyCommentConfig = commentConfig.unitAdmin?.enabled || commentConfig.areaPresident?.enabled || commentConfig.areaAdmin?.enabled || commentConfig.districtAdmin?.enabled;
  const requiredDocs = stage.requiredDocuments || [];

  // Optional supporting files. Anyone who can act on or comment on the stage may
  // attach; everyone who can open the application sees what was attached.
  const attachments: any[] = stage.attachments || [];
  const canAttach = !showAction && !isApplicationRejected && canCommentOnStage;
  const canRemoveAttachment = (att: any) => {
    if (showAction || isApplicationRejected || !userRole) return false;
    if (userRole === 'super_admin' || userRole === 'state_admin') return true;
    const uploaderId = att.uploadedBy?._id || att.uploadedBy;
    return !!userId && !!uploaderId && String(uploaderId) === String(userId);
  };

  return (
    <div className={showWarning ? 'bg-orange-50/50' : isReverted ? 'bg-purple-50/50' : ''}>
      <div className="flex items-start gap-2">
        <div className={`w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 ${
          stage.status === 'completed' ? 'bg-green-100 text-green-700' :
          stage.status === 'in_progress' ? 'bg-blue-100 text-blue-700' :
          stage.status === 'skipped' ? 'bg-gray-100 text-gray-500' :
          stage.status === 'reverted' ? 'bg-purple-100 text-purple-700' :
          showWarning ? 'bg-orange-100 text-orange-700' :
          'bg-yellow-100 text-yellow-700'
        }`}>
          {stage.status === 'completed' ? (
            <CheckCircle2 className="h-4 w-4" />
          ) : stage.status === 'reverted' ? (
            <RotateCcw className="h-4 w-4" />
          ) : showWarning ? (
            <AlertTriangle className="h-4 w-4" />
          ) : (
            <span className="text-xs font-medium">{stage.order}</span>
          )}
        </div>
        <div className="flex-1">
          <div className="flex items-center justify-between mb-1">
            <div className="flex items-center gap-1.5">
              <h4 className="font-medium text-sm">{stage.name}</h4>
              {stage.isRequired && (
                <Badge variant="outline" className="text-xs py-0 h-4 bg-red-50 text-red-700 border-red-200">
                  Required
                </Badge>
              )}
            </div>
            <Badge variant="outline" className={`text-xs py-0 h-5 ${
              stage.status === 'completed' ? 'bg-green-50 text-green-700 border-green-200' :
              stage.status === 'in_progress' ? 'bg-blue-50 text-blue-700 border-blue-200' :
              stage.status === 'skipped' ? 'bg-gray-50 text-gray-500 border-gray-200' :
              stage.status === 'reverted' ? 'bg-purple-50 text-purple-700 border-purple-200' :
              showWarning ? 'bg-orange-50 text-orange-700 border-orange-200' :
              'bg-yellow-50 text-yellow-700 border-yellow-200'
            }`}>
              {stage.status.replace('_', ' ').toUpperCase()}
            </Badge>
          </div>
          
          {stage.description && (
            <p className="text-xs text-muted-foreground mb-1">{stage.description}</p>
          )}
          
          {showWarning && (
            <div className="mb-1 text-xs text-orange-700 flex items-center gap-1">
              <AlertTriangle className="h-3 w-3" />
              Requires area coordinator action
            </div>
          )}
          
          {stage.completedAt && (
            <p className="text-xs text-muted-foreground">
              ✓ {new Date(stage.completedAt).toLocaleDateString()} {new Date(stage.completedAt).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}
              {stage.completedBy && ` by ${stage.completedBy.name || 'System'}`}
            </p>
          )}
          
          {stage.notes && (
            <p className="text-xs bg-muted/50 p-1.5 rounded mt-1">{stage.notes}</p>
          )}

          {/* Comments Section */}
          {hasAnyCommentConfig && (
            <div className="mt-2 space-y-1.5">
              {(['unitAdmin', 'areaPresident', 'areaAdmin', 'districtAdmin'] as const).map((roleKey) => {
                if (!commentConfig[roleKey]?.enabled) return null;
                const roleLabels: Record<string, string> = { unitAdmin: 'Unit Admin', areaPresident: 'Area President', areaAdmin: 'Area Admin', districtAdmin: 'District Admin' };
                const existingComment = comments[roleKey];
                const isRequiredComment = commentConfig[roleKey]?.required;
                const canManage = canManageCommentField(roleKey) && canCommentOnStage && !showAction && !isApplicationRejected;
                const isOwnField = commentFieldToRole[roleKey] === userRole;
                const isEditing = editingField === roleKey;
                const showEditor = canManage && (isEditing || !existingComment?.comment);
                return (
                  <div key={roleKey} className={`p-2 rounded border text-xs ${isRequiredComment && !existingComment?.comment ? 'border-orange-200 bg-orange-50/30' : 'bg-muted/20'}`}>
                    <div className="flex items-center gap-1 mb-1">
                      <MessageSquare className="h-3 w-3 text-muted-foreground" />
                      <span className="font-medium">{roleLabels[roleKey]}</span>
                      {isRequiredComment && (
                        <span className="text-red-500 text-xs">*</span>
                      )}
                      {canManage && !isOwnField && (
                        <span className="text-[10px] text-muted-foreground italic">(on behalf)</span>
                      )}
                      {existingComment?.comment && canManage && !isEditing && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setCommentDrafts(prev => ({ ...prev, [roleKey]: existingComment.comment }));
                            setEditingField(roleKey);
                          }}
                          className="text-[10px] h-5 px-1.5 ml-auto"
                        >
                          Edit
                        </Button>
                      )}
                    </div>
                    {existingComment?.comment && !isEditing && (
                      <div>
                        <p className="text-muted-foreground">{existingComment.comment}</p>
                        {existingComment.commentedBy && (
                          <p className="text-muted-foreground mt-0.5 text-[10px]">
                            — {existingComment.commentedBy.name || 'User'} {existingComment.commentedAt && `on ${new Date(existingComment.commentedAt).toLocaleDateString()}`}
                          </p>
                        )}
                      </div>
                    )}
                    {showEditor && (
                      <div className="flex gap-1.5 mt-1">
                        <Textarea
                          placeholder={isOwnField ? 'Add your comment...' : `Add ${roleLabels[roleKey]} comment...`}
                          value={commentDrafts[roleKey] || ''}
                          onChange={(e) => setCommentDrafts(prev => ({ ...prev, [roleKey]: e.target.value }))}
                          rows={1}
                          className="text-xs flex-1"
                        />
                        <VoiceToTextButton
                          onTranscript={(text) => setCommentDrafts(prev => ({ ...prev, [roleKey]: prev[roleKey] ? prev[roleKey] + ' ' + text : text }))}
                          size="sm"
                          className="h-7 w-7"
                        />
                        <Button
                          size="sm"
                          onClick={() => handleAddComment(roleKey)}
                          disabled={addingComment === roleKey || !(commentDrafts[roleKey] || '').trim()}
                          className="text-xs h-7 px-2"
                        >
                          {addingComment === roleKey ? <Loader2 className="h-3 w-3 animate-spin" /> : isEditing ? 'Save' : 'Add'}
                        </Button>
                        {isEditing && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setEditingField(null);
                              setCommentDrafts(prev => ({ ...prev, [roleKey]: '' }));
                            }}
                            className="text-xs h-7 px-2"
                          >
                            Cancel
                          </Button>
                        )}
                      </div>
                    )}
                    {!existingComment?.comment && !showEditor && (
                      <p className="text-muted-foreground italic">No comment yet</p>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Required Documents Section */}
          {requiredDocs.length > 0 && (
            <div className="mt-2 space-y-1.5">
              <div className="flex items-center gap-1 text-xs font-medium">
                <Upload className="h-3 w-3 text-muted-foreground" />
                Required Documents
              </div>
              {requiredDocs.map((doc: any, docIdx: number) => (
                <div key={docIdx} className={`p-2 rounded border text-xs ${doc.isRequired && !doc.uploadedFile ? 'border-orange-200 bg-orange-50/30' : 'bg-muted/20'}`}>
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1">
                      <span className="font-medium">{doc.name}</span>
                      {doc.isRequired && <span className="text-red-500">*</span>}
                    </div>
                    {doc.uploadedFile ? (
                      <a href={doc.uploadedFile} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline flex items-center gap-0.5">
                        <Eye className="h-3 w-3" /> View
                      </a>
                    ) : !showAction && canActOnStage && !isApplicationRejected ? (
                      <>
                        <input
                          type="file"
                          ref={(el) => { fileInputRefs.current[docIdx] = el; }}
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) handleDocUpload(docIdx, file);
                          }}
                        />
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => fileInputRefs.current[docIdx]?.click()}
                          disabled={uploadingDoc === docIdx}
                          className="text-xs h-6 px-2"
                        >
                          {uploadingDoc === docIdx ? <Loader2 className="h-3 w-3 animate-spin" /> : <Upload className="h-3 w-3 mr-1" />}
                          Upload
                        </Button>
                      </>
                    ) : (
                      <span className="text-muted-foreground italic">Not uploaded</span>
                    )}
                  </div>
                  {doc.description && <p className="text-muted-foreground mt-0.5">{doc.description}</p>}
                  {doc.uploadedAt && (
                    <p className="text-muted-foreground mt-0.5 text-[10px]">
                      Uploaded {new Date(doc.uploadedAt).toLocaleDateString()}
                      {doc.uploadedBy && ` by ${doc.uploadedBy.name || 'User'}`}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
          
          {/* Attachments — optional supporting files, visible up the hierarchy */}
          {(attachments.length > 0 || canAttach) && (
            <div className="mt-2 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1 text-xs font-medium">
                  <Paperclip className="h-3 w-3 text-muted-foreground" />
                  Attachments
                  <span className="text-[10px] font-normal text-muted-foreground">(optional)</span>
                </div>
                {canAttach && (
                  <>
                    <input
                      type="file"
                      ref={attachmentInputRef}
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handleAttachmentUpload(file);
                        e.target.value = '';
                      }}
                    />
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => attachmentInputRef.current?.click()}
                      disabled={uploadingAttachment}
                      className="text-xs h-6 px-2"
                    >
                      {uploadingAttachment ? <Loader2 className="h-3 w-3 animate-spin mr-1" /> : <Upload className="h-3 w-3 mr-1" />}
                      Attach file
                    </Button>
                  </>
                )}
              </div>
              {attachments.length === 0 ? (
                <p className="text-xs text-muted-foreground italic">No files attached</p>
              ) : (
                attachments.map((att: any) => (
                  <div key={att._id} className="p-2 rounded border text-xs bg-muted/20 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <a
                        href={att.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-blue-600 hover:underline flex items-center gap-1"
                      >
                        <FileText className="h-3 w-3 shrink-0" />
                        <span className="truncate">{att.name || 'Attachment'}</span>
                      </a>
                      <p className="text-muted-foreground mt-0.5 text-[10px]">
                        {att.uploadedBy?.name || 'User'}
                        {att.uploadedByRole && ` (${ROLE_LABELS[att.uploadedByRole] || att.uploadedByRole})`}
                        {att.uploadedAt && ` · ${new Date(att.uploadedAt).toLocaleDateString()}`}
                        {att.size ? ` · ${formatBytes(att.size)}` : ''}
                      </p>
                      {att.note && <p className="text-muted-foreground mt-0.5">{att.note}</p>}
                    </div>
                    {canRemoveAttachment(att) && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleAttachmentDelete(att._id)}
                        disabled={removingAttachment === att._id}
                        className="h-6 w-6 p-0 text-muted-foreground hover:text-destructive shrink-0"
                        title="Remove attachment"
                      >
                        {removingAttachment === att._id ? <Loader2 className="h-3 w-3 animate-spin" /> : <Trash2 className="h-3 w-3" />}
                      </Button>
                    )}
                  </div>
                ))
              )}
            </div>
          )}

          {/* Update Stage Form - Compact (hidden if user role not allowed on this stage) */}
          {(stage.status === 'pending' || stage.status === 'in_progress') && !showAction && canActOnStage && !isApplicationRejected && !isApplicationOnHold && (
            <div className="mt-2">
              {!showUpdateForm ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setShowUpdateForm(true)}
                  className="text-xs h-7"
                >
                  Update Status
                </Button>
              ) : (
                <div className="space-y-1.5 p-2 bg-muted/30 rounded border">
                  <Label className="text-xs">Notes (optional)</Label>
                  <Textarea
                    placeholder="Add notes..."
                    value={stageNotes}
                    onChange={(e) => setStageNotes(e.target.value)}
                    rows={2}
                    className="text-xs"
                  />
                  <div className="flex gap-1.5">
                    <Button
                      size="sm"
                      onClick={() => handleUpdateStage('completed')}
                      disabled={updating}
                      className="bg-green-600 hover:bg-green-700 text-xs h-7"
                    >
                      {updating ? <Loader2 className="h-3 w-3 animate-spin" /> : <CheckCircle className="h-3 w-3 mr-1" />}
                      Complete
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setShowUpdateForm(false);
                        setStageNotes('');
                      }}
                      disabled={updating}
                      className="text-xs h-7"
                    >
                      Cancel
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Restriction hint when user cannot act on this stage */}
          {(stage.status === 'pending' || stage.status === 'in_progress') && !showAction && !canActOnStage && allowedRoles.length > 0 && (
            <p className="text-[11px] text-muted-foreground italic mt-2">
              You do not have permission to act on this stage. Allowed roles: {allowedRoles.join(', ')}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};

interface ApplicationDetailModalProps {
  isOpen: boolean;
  applicationId: string | null;
  onClose: () => void;
  onActionComplete?: () => void;
  canApprove?: boolean;
}

export const ApplicationDetailModal: React.FC<ApplicationDetailModalProps> = ({
  isOpen,
  applicationId,
  onClose,
  onActionComplete,
  canApprove = false
}) => {
  const { toast } = useToast();
  const { user } = useAuth();
  const [application, setApplication] = useState<any>(null);
  const [payments, setPayments] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [formConfig, setFormConfig] = useState<any>(null);
  const [processingAction, setProcessingAction] = useState(false);
  const [showAction, setShowAction] = useState<"approve" | "reject" | "revert" | null>(null);
  const [remarks, setRemarks] = useState("");
  const [revertTargetRole, setRevertTargetRole] = useState<string>("");
  const [availableRevertRoles, setAvailableRevertRoles] = useState<any[]>([]);
  const [loadingRevertRoles, setLoadingRevertRoles] = useState(false);
  const [forwardToCommittee, setForwardToCommittee] = useState(false);
  const [approvedAmount, setApprovedAmount] = useState(0);
  
  // Helper function to calculate date based on days from approval
  const calculateDate = (daysFromApproval: number) => {
    const today = new Date();
    const futureDate = new Date(today);
    futureDate.setDate(today.getDate() + daysFromApproval);
    return futureDate.toISOString().split('T')[0];
  };
  
  const [distributionTimeline, setDistributionTimeline] = useState([
    { id: 1, phase: "First Installment", percentage: 40, date: calculateDate(1) },
  ]);
  
  // Recurring payment state
  const [isRecurring, setIsRecurring] = useState(false);
  const [recurringPeriod, setRecurringPeriod] = useState<'monthly' | 'quarterly' | 'semi_annually' | 'annually'>('monthly');
  const [numberOfPayments, setNumberOfPayments] = useState(12);
  const [amountPerPayment, setAmountPerPayment] = useState(0);
  const [recurringStartDate, setRecurringStartDate] = useState('');

  // Transfer application state
  const [showTransferModal, setShowTransferModal] = useState(false);

  // Full edit of the submitted form (state / super admin only)
  const [showEditModal, setShowEditModal] = useState(false);

  // Duplicate check state
  const [recheckingDuplicates, setRecheckingDuplicates] = useState(false);

  // Requested amount inline edit (special cases — a scheme's flat figure does
  // not fit every applicant)
  const [editingRequestedAmount, setEditingRequestedAmount] = useState(false);
  const [requestedAmountDraft, setRequestedAmountDraft] = useState('');
  const [savingRequestedAmount, setSavingRequestedAmount] = useState(false);

  useEffect(() => {
    if (isOpen && applicationId) {
      fetchApplicationDetails();
    }
  }, [isOpen, applicationId]);

  // Lock body scroll when modal is open to prevent navbar layout shift
  useEffect(() => {
    if (isOpen) {
      const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
      document.body.style.overflow = 'hidden';
      document.body.style.paddingRight = `${scrollbarWidth}px`;
    }
    return () => {
      document.body.style.overflow = '';
      document.body.style.paddingRight = '';
    };
  }, [isOpen]);

  useEffect(() => {
    if (application) {
      setApprovedAmount(application.requestedAmount || 0);
    }
  }, [application]);

  // Set default recurring start date when recurring is enabled
  useEffect(() => {
    if (isRecurring && !recurringStartDate) {
      // Default to 7 days from now
      setRecurringStartDate(calculateDate(7));
    }
  }, [isRecurring]);

  // Fetch available roles when revert action is shown
  useEffect(() => {
    const fetchAvailableRoles = async () => {
      if (showAction === "revert" && application?._id) {
        setLoadingRevertRoles(true);
        try {
          const response = await applicationsApi.getAvailableRevertRoles(application._id);
          const responseData = response.data as any;
          if (response.success && responseData?.availableRoles) {
            setAvailableRevertRoles(responseData.availableRoles);
            // Show info message if no users available (not an error)
            if (responseData.message) {
              toast({
                title: "Information",
                description: responseData.message,
                variant: "default"
              });
            }
          } else {
            setAvailableRevertRoles([]);
          }
        } catch (error: any) {
          console.error('Failed to fetch available revert roles:', error);
          // Don't show error toast if it's a 404 (route not found) - server might be restarting
          const isRouteError = error.message?.includes('not found') || error.response?.status === 404;
          if (!isRouteError) {
            toast({
              title: "Error",
              description: error.message || "Failed to load available roles",
              variant: "destructive"
            });
          }
          setAvailableRevertRoles([]);
        } finally {
          setLoadingRevertRoles(false);
        }
      }
    };
    
    fetchAvailableRoles();
  }, [showAction, application?._id]);

  // Only the roles the API's PUT /applications/:id accepts may edit the amount
  const canEditRequestedAmount = !!user && ['super_admin', 'state_admin', 'district_admin'].includes(user.role);

  // Editing submitted answers and documents is reserved for state / super admins
  const canEditApplication = !!user && ['super_admin', 'state_admin'].includes(user.role);

  const startEditingRequestedAmount = () => {
    setRequestedAmountDraft(String(application?.requestedAmount ?? 0));
    setEditingRequestedAmount(true);
  };

  const saveRequestedAmount = async () => {
    if (!applicationId) return;
    const value = Number(requestedAmountDraft);
    if (!Number.isFinite(value) || value < 1) {
      toast({ title: 'Invalid amount', description: 'Enter a positive amount.', variant: 'destructive' });
      return;
    }

    // approvedAmount must never exceed requestedAmount — the approval flow and
    // the distribution timeline both rely on it
    const approved = application?.approvedAmount || 0;
    if (approved > 0 && value < approved) {
      toast({
        title: 'Amount too low',
        description: `Already approved for \u20b9${approved.toLocaleString('en-IN')}. The requested amount cannot be below that.`,
        variant: 'destructive'
      });
      return;
    }

    setSavingRequestedAmount(true);
    try {
      await applicationsApi.update(applicationId, { requestedAmount: value });
      toast({ title: 'Amount updated', description: `Requested amount set to \u20b9${value.toLocaleString('en-IN')}.` });
      setEditingRequestedAmount(false);
      await fetchApplicationDetails();
      onActionComplete?.();
    } catch (err) {
      toast({
        title: 'Error',
        description: err instanceof Error ? err.message : 'Failed to update the requested amount',
        variant: 'destructive'
      });
    } finally {
      setSavingRequestedAmount(false);
    }
  };

  const fetchApplicationDetails = async () => {
    if (!applicationId) return;

    setLoading(true);
    try {
      const response = await applicationsApi.getById(applicationId);
      console.log('📋 Application Detail Response:', response);
      
      // Handle different response structures
      let applicationData = null;
      
      if (response.success) {
        // Check multiple possible locations for the application data
        if (response.data?.application) {
          applicationData = response.data.application;
        } else if (response.data) {
          // Sometimes the data is directly in response.data
          applicationData = response.data;
        }
      }
      
      if (applicationData) {
        console.log('✅ Application data loaded:', applicationData.applicationNumber);
        console.log('📊 Application stages:', applicationData.applicationStages);
        console.log('📜 Stage history:', applicationData.stageHistory);
        setApplication(applicationData);
        
        // Extract payments if included in response
        if (response.data?.payments) {
          console.log('💰 Payments loaded:', response.data.payments.length);
          setPayments(response.data.payments);
        }
        
        // Fetch form configuration to get field labels
        if (applicationData.scheme?._id) {
          fetchFormConfiguration(applicationData.scheme._id);
        }
      } else {
        console.error('❌ No application data found in response');
        throw new Error('Application data not found in response');
      }
    } catch (error: any) {
      console.error('❌ Error fetching application:', error);
      toast({
        title: "Error",
        description: error.message || "Failed to load application details",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!application?._id) return;
    setDownloadingPdf(true);
    try {
      const { applications: applicationsApiObj } = await import('../../lib/api');
      const blob = await applicationsApiObj.downloadPdf(application._id);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `Application_${application.applicationNumber || application._id}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
    } catch {
      toast({ title: 'Download Failed', description: 'Could not download application PDF.', variant: 'destructive' });
    } finally {
      setDownloadingPdf(false);
    }
  };

  const fetchFormConfiguration = async (schemeId: string) => {
    try {
      console.log('📋 Fetching form config for scheme:', schemeId);
      const { schemes } = await import('../../lib/api');
      const response = await schemes.getFormConfig(schemeId);
      console.log('📋 Form config response:', response);
      
      if (response.success && response.data?.formConfiguration) {
        setFormConfig(response.data.formConfiguration);
        console.log('✅ Form config loaded with', response.data.formConfiguration.pages?.length || 0, 'pages');
        
        // Log all field IDs for debugging
        if (response.data.formConfiguration.pages) {
          response.data.formConfiguration.pages.forEach((page: any, pageIdx: number) => {
            page.sections?.forEach((section: any, sectionIdx: number) => {
              section.fields?.forEach((field: any, fieldIdx: number) => {
                console.log(`  Field [${pageIdx}.${sectionIdx}.${fieldIdx}]:`, {
                  id: field.id,
                  name: field.name,
                  label: field.label
                });
              });
            });
          });
        }
      } else {
        console.log('⚠️ No form configuration in response');
      }
    } catch (error) {
      console.error('❌ Error fetching form configuration:', error);
    }
  };

  const loadSchemeDefaults = () => {
    if (application?.scheme?.distributionTimeline && application.scheme.distributionTimeline.length > 0) {
      const schemeDefaults = application.scheme.distributionTimeline.map((item: any, index: number) => ({
        id: index + 1,
        phase: item.description || `Phase ${index + 1}`,
        percentage: item.percentage || 0,
        date: calculateDate(item.daysFromApproval || 0)
      }));
      setDistributionTimeline(schemeDefaults);
      toast({
        title: "Success",
        description: "Loaded default distribution timeline from scheme"
      });
    } else {
      toast({
        title: "Info",
        description: "No default distribution timeline found in scheme",
        variant: "default"
      });
    }
  };

  const addDistributionPhase = () => {
    const newId = Math.max(...distributionTimeline.map(item => item.id), 0) + 1;
    setDistributionTimeline([...distributionTimeline, { id: newId, phase: "", percentage: 0, date: "" }]);
  };

  const removeDistributionPhase = (id: number) => {
    setDistributionTimeline(distributionTimeline.filter(item => item.id !== id));
  };

  const updateDistributionPhase = (id: number, field: string, value: any) => {
    setDistributionTimeline(distributionTimeline.map(item =>
      item.id === id ? { ...item, [field]: value } : item
    ));
  };

  const handleApproveApplication = async () => {
    if (!application || !remarks.trim()) {
      toast({ 
        title: "Error", 
        description: "Please provide remarks/comments", 
        variant: "destructive" 
      });
      return;
    }

    // Validate approved amount > 0
    if (!forwardToCommittee && (!approvedAmount || approvedAmount <= 0)) {
      toast({ 
        title: "Validation Error", 
        description: "Approved amount must be greater than zero. Zero amount ആയി approve ചെയ്യാൻ കഴിയില്ല.", 
        variant: "destructive" 
      });
      return;
    }
    
    setProcessingAction(true);
    try {
      // Convert distribution timeline to the format expected by the backend
      const timelineData = distributionTimeline.map(phase => ({
        description: phase.phase,
        percentage: phase.percentage,
        amount: Math.round(approvedAmount * (phase.percentage / 100)),
        expectedDate: phase.date
      }));

      // Build recurring config if enabled (for both direct approval and committee forwarding)
      let recurringConfig = null;
      if (isRecurring) {
        recurringConfig = {
          period: recurringPeriod,
          numberOfPayments,
          amountPerPayment,
          startDate: recurringStartDate,
          hasDistributionTimeline: distributionTimeline.length > 0 && distributionTimeline.some(p => p.percentage > 0)
        };
      }

      let response;
      
      // If interview_scheduled, use interview complete API
      if (application.status === 'interview_scheduled') {
        response = await interviews.complete(application.applicationNumber, {
          result: 'passed',
          notes: remarks,
          distributionTimeline: forwardToCommittee ? undefined : timelineData,
          forwardToCommittee: forwardToCommittee || false,
          interviewReport: remarks,
          isRecurring: isRecurring,
          recurringConfig: recurringConfig
        });
      } else {
        // For pending/under_review without interview requirement, use direct approval API
        response = await applicationsApi.approve(application._id, {
          approvedAmount: approvedAmount,
          comments: remarks,
          distributionTimeline: timelineData
        });
      }

      // request() throws on non-2xx, so reaching here means success
      if (forwardToCommittee) {
        toast({ 
          title: "Forwarded to Committee", 
          description: "Application has been forwarded to committee for approval" 
        });
      } else {
        const message = isRecurring 
          ? `Application approved with ${numberOfPayments} recurring payments`
          : 'Application approved successfully';
        toast({ 
          title: "Success", 
          description: message
        });
      }
      setShowAction(null);
      setRemarks("");
      setForwardToCommittee(false);
      // Call onActionComplete before onClose to ensure refresh happens
      if (onActionComplete) onActionComplete();
      onClose();
    } catch (error: any) {
      toast({ 
        title: "Error", 
        description: error.message || "Failed to approve application", 
        variant: "destructive" 
      });
    } finally {
      setProcessingAction(false);
    }
  };

  const handleRejectApplication = async () => {
    if (!application || !remarks.trim()) {
      toast({ 
        title: "Error", 
        description: "Please provide reason for rejection", 
        variant: "destructive" 
      });
      return;
    }
    
    setProcessingAction(true);
    try {
      let response;
      
      // If interview_scheduled, use interview complete API
      if (application.status === 'interview_scheduled') {
        response = await interviews.complete(application.applicationNumber, {
          result: 'failed',
          notes: remarks
        });
      } else {
        // For pending/under_review without interview requirement, use direct rejection API
        response = await applicationsApi.review(application._id, {
          status: 'rejected',
          comments: remarks
        });
      }

      // request() throws on non-2xx, so reaching here means success
      toast({ 
        title: "Success", 
        description: "Application rejected successfully" 
      });
      setShowAction(null);
      setRemarks("");
      // Call onActionComplete before onClose to ensure refresh happens
      if (onActionComplete) onActionComplete();
      onClose();
    } catch (error: any) {
      toast({ 
        title: "Error", 
        description: error.message || "Failed to reject application", 
        variant: "destructive" 
      });
    } finally {
      setProcessingAction(false);
    }
  };

  const handleRevertApplication = async () => {
    if (!application || !remarks.trim() || !revertTargetRole) {
      toast({ 
        title: "Error", 
        description: "Please select a target role and provide a reason", 
        variant: "destructive" 
      });
      return;
    }
    
    setProcessingAction(true);
    try {
      const response = await applicationsApi.revert(application._id, {
        targetRole: revertTargetRole,
        reason: remarks
      });

      if (response.success) {
        toast({ 
          title: "Success", 
          description: response.message || "Application forwarded successfully" 
        });
        setShowAction(null);
        setRemarks("");
        setRevertTargetRole("");
        setAvailableRevertRoles([]);
        fetchApplicationDetails();
        if (onActionComplete) onActionComplete();
      }
    } catch (error: any) {
      const errorMessage = error.response?.data?.message || error.message || "Failed to forward application";
      // Check if it's a "no users" message vs a real error
      const isNoUsersError = errorMessage.includes("No active users found") || errorMessage.includes("No users found");
      
      toast({ 
        title: isNoUsersError ? "Information" : "Error", 
        description: errorMessage, 
        variant: isNoUsersError ? "default" : "destructive"
      });
    } finally {
      setProcessingAction(false);
    }
  };

  const getStatusColor = (status: string) => {
    const colors: Record<string, string> = {
      pending: 'bg-yellow-500',
      submitted: 'bg-blue-500',
      interview_scheduled: 'bg-indigo-500',
      interview_completed: 'bg-purple-500',
      approved: 'bg-green-500',
      rejected: 'bg-red-500',
      completed: 'bg-gray-500',
      on_hold: 'bg-amber-500',
      cancelled: 'bg-gray-400',
      disbursed: 'bg-teal-500'
    };
    return colors[status] || 'bg-gray-500';
  };

  const formatFieldValue = (value: any): string => {
    if (value === null || value === undefined) return 'N/A';
    if (typeof value === 'boolean') return value ? 'Yes' : 'No';
    if (typeof value === 'object') {
      if (Array.isArray(value)) return value.join(', ');
      return JSON.stringify(value, null, 2);
    }
    return String(value);
  };

  // Detect flat table format: { "0_0": "val", "1_0": "val", ... }
  const isFlatTableObject = (val: any): boolean => {
    if (!val || typeof val !== 'object' || Array.isArray(val)) return false;
    const keys = Object.keys(val);
    return keys.length > 0 && keys.every((k: string) => /^\d+_\d+$/.test(k));
  };

  // Convert flat { "row_col": "val" } to 2D string[][]
  const flatTableTo2D = (obj: Record<string, string>): string[][] => {
    let maxRow = 0, maxCol = 0;
    for (const k of Object.keys(obj)) {
      const [r, c] = k.split('_').map(Number);
      if (r > maxRow) maxRow = r;
      if (c > maxCol) maxCol = c;
    }
    const result: string[][] = Array.from({ length: maxRow + 1 }, () => Array(maxCol + 1).fill(''));
    for (const [k, v] of Object.entries(obj)) {
      const [r, c] = k.split('_').map(Number);
      result[r][c] = v || '';
    }
    return result;
  };

  const getFieldConfig = (fieldKey: string): any | null => {
    if (!formConfig?.pages) return null;
    for (const page of formConfig.pages) {
      const fieldsToCheck = [...(page.fields || [])];
      if (page.sections) {
        for (const section of page.sections) {
          if (section.fields) fieldsToCheck.push(...section.fields);
        }
      }
      const fieldKeyNumber = fieldKey.match(/field_(\d+)/)?.[1];
      const field = fieldsToCheck.find((f: any) => {
        const fieldIdStr = String(f.id);
        return (
          fieldIdStr === fieldKeyNumber ||
          f.id === parseInt(fieldKeyNumber || '0', 10)
        );
      });
      if (field) return field;
    }
    return null;
  };

  const renderTableValue = (value: any, fieldConfig: any, fieldKey?: string, formData?: any) => {
    const colCount = fieldConfig?.columns || 2;
    const baseRowCount = fieldConfig?.rows || 2;
    const columnTitles: string[] = fieldConfig?.columnTitles || [];
    const rowTitles: string[] = fieldConfig?.rowTitles || [];
    const hasRowLabels = rowTitles.some((t: string) => t);
    const firstColumnHeader: string = fieldConfig?.firstColumnHeader || "";

    // Check for row metadata (dynamic row duplication)
    const metaKey = fieldKey ? `${fieldKey}__rowMeta` : null;
    const rowMeta: { sourceRow: number; duplicateIndex: number }[] | null =
      metaKey && formData?.[metaKey] && Array.isArray(formData[metaKey])
        ? formData[metaKey]
        : null;

    const actualRowCount = rowMeta ? rowMeta.length : baseRowCount;

    // Normalize value to 2D array (handle both 2D arrays and flat { "row_col": val } objects)
    const normalizedValue: string[][] = Array.isArray(value)
      ? value
      : isFlatTableObject(value)
        ? flatTableTo2D(value as Record<string, string>)
        : [];

    // Derive actual dimensions from data when available
    const derivedRowCount = normalizedValue.length > 0 ? normalizedValue.length : actualRowCount;
    const derivedColCount = normalizedValue.length > 0
      ? Math.max(colCount, ...normalizedValue.map(r => r.length))
      : colCount;

    const tableData = normalizedValue.length > 0
      ? normalizedValue
      : Array.from({ length: derivedRowCount }, () => Array(derivedColCount).fill(''));

    // Compute row label from metadata or fall back to static titles
    const getRowLabel = (rowIndex: number) => {
      if (rowMeta && rowMeta[rowIndex]) {
        const meta = rowMeta[rowIndex];
        const baseLabel = rowTitles[meta.sourceRow] || `Row ${meta.sourceRow + 1}`;
        return meta.duplicateIndex > 0 ? `${baseLabel} (${meta.duplicateIndex})` : baseLabel;
      }
      return rowTitles[rowIndex] || `Row ${rowIndex + 1}`;
    };

    // Auto-totals are derived from the submitted cells, never stored
    const totals = getActiveTotals(fieldConfig);
    const showLabelColumn = hasRowLabels || !!totals?.rowLabel;
    const { columnTotals, rowTotals, grandTotal } = computeTableTotals(
      tableData.slice(0, derivedRowCount),
      colCount,
      derivedColCount,
    );

    return (
      <div className="overflow-auto rounded border">
        <table className="w-full text-sm border-collapse">
          <thead>
            <tr className="bg-muted">
              {showLabelColumn && <th className="border p-2 text-xs font-medium text-left text-muted-foreground">{firstColumnHeader}</th>}
              {Array.from({ length: derivedColCount }, (_, i) => (
                <th key={i} className="border p-2 text-xs font-semibold text-left">
                  {columnTitles[i] || `Column ${i + 1}`}
                </th>
              ))}
              {totals?.columnLabel && <th className="border p-2 text-xs font-semibold text-left">{totals.columnLabel}</th>}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: derivedRowCount }, (_, r) => (
              <tr key={r} className={r % 2 === 0 ? '' : 'bg-muted/30'}>
                {showLabelColumn && (
                  <td className="border p-2 text-xs font-medium text-muted-foreground bg-muted/50 whitespace-nowrap">
                    {hasRowLabels ? getRowLabel(r) : ''}
                  </td>
                )}
                {Array.from({ length: derivedColCount }, (_, c) => (
                  <td key={c} className="border p-2 text-xs">
                    {tableData[r]?.[c] || <span className="text-muted-foreground italic">—</span>}
                  </td>
                ))}
                {totals?.columnLabel && (
                  <td className="border p-2 text-xs font-medium bg-muted/40">{formatTotal(rowTotals[r])}</td>
                )}
              </tr>
            ))}
            {totals?.rowLabel && (
              <tr className="bg-muted/60 font-semibold">
                <td className="border p-2 text-xs whitespace-nowrap">{totals.rowLabel}</td>
                {Array.from({ length: derivedColCount }, (_, c) => (
                  <td key={c} className="border p-2 text-xs">{formatTotal(columnTotals[c])}</td>
                ))}
                {totals.columnLabel && <td className="border p-2 text-xs">{formatTotal(grandTotal)}</td>}
              </tr>
            )}
          </tbody>
        </table>
      </div>
    );
  };

  const getFieldLabel = (fieldKey: string): string => {
    console.log('🔍 Looking up label for field:', fieldKey);
    console.log('- Form config available:', !!formConfig);
    console.log('- Form config pages:', formConfig?.pages?.length || 0);
    
    // Try to find the field label from form configuration
    if (formConfig?.pages) {
      for (const page of formConfig.pages) {
        // Check if page has fields directly or in sections
        const fieldsToCheck = page.fields || [];
        
        // Also check sections if they exist
        if (page.sections) {
          for (const section of page.sections) {
            if (section.fields) {
              fieldsToCheck.push(...section.fields);
            }
          }
        }
        
        // Now search through all fields
        const field = fieldsToCheck.find((f: any) => {
          // Extract number from field_X format (e.g., "field_1" -> "1")
          const fieldKeyNumber = fieldKey.match(/field_(\d+)/)?.[1];
          
          // Convert field.id to string for comparison
          const fieldIdStr = String(f.id);
          
          // Match field_X with id: X
          const matches = 
            fieldIdStr === fieldKeyNumber ||
            String(f.id) === fieldKeyNumber ||
            f.id === parseInt(fieldKeyNumber || '0', 10);
          
          if (matches) {
            console.log('✅ Found matching field:', {
              fieldId: f.id,
              fieldLabel: f.label,
              fieldType: f.type,
              matchedWith: fieldKey,
              extractedNumber: fieldKeyNumber
            });
          }
          return matches;
        });
        
        if (field) {
          const label = field.label || field.name || fieldKey;
          console.log('✅ Using label:', label);
          return label;
        }
      }
    }
    
    console.log('⚠️ No form config match, using fallback for:', fieldKey);
    
    // Improved fallback: Clean up the field key
    let cleanLabel = fieldKey;
    
    // If it's just "field_X", try to make it more readable
    if (/^field_\d+$/i.test(fieldKey)) {
      // Extract the number
      const match = fieldKey.match(/\d+/);
      if (match) {
        cleanLabel = `Custom Field ${match[0]}`;
      }
    } else {
      // Clean up other formats
      cleanLabel = cleanLabel
        .replace(/field_/gi, '')
        .replace(/_/g, ' ')
        .replace(/([A-Z])/g, ' $1')
        .trim()
        .split(' ')
        .map(word => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
        .join(' ');
    }
    
    console.log('📝 Fallback label:', cleanLabel);
    return cleanLabel || fieldKey;
  };

  const renderFormData = (submittedData: any) => {
    if (!submittedData || typeof submittedData !== 'object') {
      return (
        <div className="text-center py-8 bg-muted/50 rounded-lg">
          <FileText className="h-12 w-12 text-muted-foreground mx-auto mb-3" />
          <p className="text-muted-foreground">No custom form data submitted</p>
          <p className="text-xs text-muted-foreground mt-1">
            This application may have been created before form configuration was set up
          </p>
        </div>
      );
    }

    // Auto-sum fields show the total of the current answers
    const formData = applyAutoSums(submittedData, formConfig);

    // Profile photo fields are shown in the top-right frame, not in the grid
    const photoFields = profilePhotoFields(formConfig);
    const photoKeys = new Set(photoFields.map(f => f.key));
    const entries = Object.entries(formData).filter(([key]) => 
      // Filter out internal fields and row metadata keys
      !['_id', '__v', 'id'].includes(key) && !key.endsWith('__rowMeta') && !photoKeys.has(key)
    );
    
    if (entries.length === 0 && photoFields.length === 0) {
      return (
        <div className="text-center py-8 bg-muted/50 rounded-lg">
          <FileText className="h-12 w-12 text-muted-foreground mx-auto mb-3" />
          <p className="text-muted-foreground">No custom form fields filled</p>
          <p className="text-xs text-muted-foreground mt-1">
            The beneficiary submitted this application without additional form data
          </p>
        </div>
      );
    }

    // Split entries into table fields (span full width) and regular fields (grid)
    const regularEntries: [string, any][] = [];
    const tableEntries: [string, any][] = [];

    for (const entry of entries) {
      const config = getFieldConfig(entry[0]);
      if (config?.type === 'row' || config?.type === 'column' || Array.isArray(entry[1]) || isFlatTableObject(entry[1])) {
        tableEntries.push(entry);
      } else {
        regularEntries.push(entry);
      }
    }

    const renderFieldValue = (key: string, value: any) => {
      const config = getFieldConfig(key);
      const isFileField = config?.type === 'file';

      // Handle CDN/server URL string
      if (typeof value === 'string' && value.startsWith('http')) {
        const isImage = /\.(jpg|jpeg|png|gif|webp)(\?.*)?$/i.test(value);
        const isPdf = /\.pdf(\?.*)?$/i.test(value);
        const fileName = decodeURIComponent(value.split('/').pop()?.split('?')[0] || 'file');
        return (
          <div className="space-y-1">
            {isImage && (
              <img
                src={value}
                alt={fileName}
                className="max-h-40 max-w-full rounded border object-contain"
              />
            )}
            <a
              href={value}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-blue-600 hover:underline text-xs"
            >
              <Download className="h-3 w-3" />
              {isPdf ? `${fileName} (PDF)` : fileName}
            </a>
          </div>
        );
      }

      // Handle base64/dataUrl file objects: { fileName, mimeType, dataUrl }
      if ((isFileField || (value && typeof value === 'object' && value.dataUrl)) && value?.dataUrl) {
        const isImage = value.mimeType?.startsWith('image/');
        const isPdf = value.mimeType === 'application/pdf';
        const name: string = value.fileName || value.originalName || 'file';
        return (
          <div className="space-y-1">
            {isImage && (
              <img
                src={value.dataUrl}
                alt={name}
                className="max-h-40 max-w-full rounded border object-contain"
              />
            )}
            <a
              href={value.dataUrl}
              download={name}
              className="inline-flex items-center gap-1 text-blue-600 hover:underline text-xs"
            >
              <Download className="h-3 w-3" />
              {isPdf ? `${name} (PDF)` : name}
            </a>
          </div>
        );
      }

      return <span>{formatFieldValue(value)}</span>;
    };

    return (
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
        {/* Profile photo sits at the top right, like a printed application */}
        {photoFields.length > 0 && (
          <div className="flex gap-4 sm:order-last">
            {photoFields.map(({ key, label }) => (
              <div key={key} className="flex flex-col items-center gap-1">
                <ProfilePhotoBox src={photoSrc(formData[key])} />
                <span className="text-xs text-muted-foreground">{label}</span>
              </div>
            ))}
          </div>
        )}
      <div className="min-w-0 flex-1 space-y-4">
        {/* Regular key-value fields in 2-col grid */}
        {regularEntries.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {regularEntries.map(([key, value]) => {
              const label = getFieldLabel(key);
              return (
                <div key={key} className="space-y-1">
                  <label className="text-sm font-medium text-muted-foreground">
                    {label}
                  </label>
                  <div className="text-sm bg-muted p-2 rounded-md break-words">
                    {renderFieldValue(key, value)}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Table (Row/Column) fields span full width */}
        {tableEntries.map(([key, value]) => {
          const label = getFieldLabel(key);
          const config = getFieldConfig(key);
          return (
            <div key={key} className="space-y-2">
              <label className="text-sm font-medium text-muted-foreground">{label}</label>
              {renderTableValue(value, config, key, formData)}
            </div>
          );
        })}
      </div>
      </div>
    );
  };

  const getPaymentStatusConfig = (payment: any) => {
    const status = payment.status;
    const dueDate = payment.timeline?.expectedCompletionDate ? new Date(payment.timeline.expectedCompletionDate) : null;
    const today = new Date();
    const diffDays = dueDate ? Math.floor((dueDate.getTime() - today.getTime()) / (1000 * 60 * 60 * 24)) : 0;
    
    if (status === 'completed') {
      return { color: 'bg-green-50 text-green-700 border-green-200', label: 'COMPLETED' };
    }
    if (status === 'processing') {
      return { color: 'bg-blue-50 text-blue-700 border-blue-200', label: 'PROCESSING' };
    }
    if (status === 'failed') {
      return { color: 'bg-red-50 text-red-700 border-red-200', label: 'FAILED' };
    }
    if (status === 'cancelled') {
      return { color: 'bg-gray-50 text-gray-700 border-gray-200', label: 'CANCELLED' };
    }
    if (status === 'pending' && dueDate && diffDays < 0) {
      return { color: 'bg-red-50 text-red-700 border-red-200', label: 'OVERDUE' };
    }
    if (status === 'pending' && dueDate && diffDays <= 7) {
      return { color: 'bg-orange-50 text-orange-700 border-orange-200', label: 'DUE SOON' };
    }
    return { color: 'bg-yellow-50 text-yellow-700 border-yellow-200', label: 'UPCOMING' };
  };

  if (!isOpen) return null;

  const canTransfer = canTransferApplication(user, application);

  const handleRecheckDuplicates = async () => {
    setRecheckingDuplicates(true);
    try {
      const res = await applicationsApi.getDuplicates(application._id) as any;
      setApplication((prev: any) => ({ ...prev, duplicateInfo: res?.duplicateInfo || res }));
      toast({ title: 'Duplicate check complete' });
    } catch {
      toast({ title: 'Error', description: 'Could not re-check duplicates.', variant: 'destructive' });
    } finally {
      setRecheckingDuplicates(false);
    }
  };

  return ReactDOM.createPortal(
    <>
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50">
      <div className="bg-background rounded-lg shadow-lg w-full min-w-[60vw] max-w-4xl max-h-[90vh] overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b">
          <div className="flex items-center gap-3">
            <FileText className="h-6 w-6 text-primary" />
            <div>
              <h2 className="text-2xl font-bold">Application Details</h2>
              {application && (
                <p className="text-sm text-muted-foreground">
                  {application.applicationNumber}
                </p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2">
            {application && canEditApplication && !showAction && (
              <Button variant="outline" size="sm" onClick={() => setShowEditModal(true)} disabled={loading}>
                <Pencil className="h-4 w-4 mr-1" />
                Edit Application
              </Button>
            )}
            {application && (
              <Button variant="outline" size="sm" onClick={handleDownloadPdf} disabled={downloadingPdf}>
                {downloadingPdf ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : <Download className="h-4 w-4 mr-1" />}
                Download Application
              </Button>
            )}
            <Button variant="ghost" size="icon" onClick={onClose}>
              <X className="h-5 w-5" />
            </Button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="flex items-center justify-center py-12">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
            </div>
          ) : application ? (
            <>
              {/* Show action form OR application details */}
              {showAction ? (
                <div className="p-6 space-y-6">
                  {showAction === "approve" && (
                    <>
                      {/* Approved Amount Input */}
                      <div className="space-y-2 mb-4">
                        <Label className="font-semibold">Approved Amount <span className="text-destructive">*</span></Label>
                        <div className="relative">
                          <IndianRupee className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                          <Input
                            type="number"
                            placeholder="Enter approved amount"
                            value={approvedAmount}
                            onChange={(e) => setApprovedAmount(Number(e.target.value))}
                            className={`pl-10 ${!approvedAmount || approvedAmount <= 0 ? 'border-destructive' : ''}`}
                            min={0}
                            max={application?.requestedAmount}
                            disabled={forwardToCommittee}
                          />
                        </div>
                        {!forwardToCommittee && (!approvedAmount || approvedAmount <= 0) && (
                          <p className="text-xs text-destructive font-medium flex items-center gap-1">
                            <AlertCircle className="h-3 w-3" />
                            Approved amount zero ആണ്, approve ചെയ്യാൻ കഴിയില്ല. Amount zero-യേക്കാൾ കൂടുതൽ ആയിരിക്കണം.
                          </p>
                        )}
                        <p className="text-xs text-muted-foreground">
                          {forwardToCommittee 
                            ? "Approved amount will be determined by committee" 
                            : `Enter the approved amount (max: ₹${application?.requestedAmount?.toLocaleString('en-IN')})`
                          }
                        </p>
                      </div>

                      {/* Recurring Payment Configuration - Can be configured for both direct approval and committee review */}
                      <div className="rounded-lg border-2 border-blue-200 p-4 space-y-4 bg-gradient-to-br from-blue-50 to-blue-50/30 mb-4">
                        <div className="flex items-start justify-between">
                          <div className="flex items-center space-x-3">
                            <div className="p-2 bg-blue-100 rounded-lg">
                              <Repeat className="h-5 w-5 text-blue-600" />
                            </div>
                            <div>
                              <Label htmlFor="recurring-detail" className="text-base font-semibold cursor-pointer">
                                Recurring Payments
                              </Label>
                              <p className="text-xs text-muted-foreground mt-1">
                                {forwardToCommittee 
                                  ? "Configure recurring payments for committee review (committee can modify)" 
                                  : "Enable for monthly, quarterly, or yearly payments"}
                              </p>
                            </div>
                          </div>
                          <Checkbox
                            id="recurring-detail"
                            checked={isRecurring}
                            onCheckedChange={(checked) => {
                              setIsRecurring(checked as boolean);
                              if (checked && approvedAmount > 0 && numberOfPayments > 0) {
                                setAmountPerPayment(Math.round(approvedAmount / numberOfPayments));
                              }
                            }}
                            className="mt-1"
                          />
                        </div>

                        {isRecurring && (
                          <div className="space-y-4 pt-3 border-t-2 border-blue-200">
                            <div className="grid md:grid-cols-2 gap-3">
                              <div className="space-y-2">
                                <Label className="font-medium">Recurring Period *</Label>
                                <Select value={recurringPeriod} onValueChange={(value: any) => setRecurringPeriod(value)}>
                                  <SelectTrigger className="h-10">
                                    <SelectValue />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="monthly">📅 Monthly (12/year)</SelectItem>
                                    <SelectItem value="quarterly">📅 Quarterly (4/year)</SelectItem>
                                    <SelectItem value="semi_annually">📅 Semi-Annually (2/year)</SelectItem>
                                    <SelectItem value="annually">📅 Annually (1/year)</SelectItem>
                                  </SelectContent>
                                </Select>
                              </div>

                              <div className="space-y-2">
                                <Label className="font-medium">Number of Cycles *</Label>
                                <Input
                                  type="number"
                                  value={numberOfPayments}
                                  onChange={(e) => {
                                    const num = Number(e.target.value);
                                    setNumberOfPayments(num);
                                    if (approvedAmount > 0 && num > 0) {
                                      setAmountPerPayment(Math.round(approvedAmount / num));
                                    }
                                  }}
                                  min={1}
                                  max={60}
                                  placeholder="e.g., 12"
                                  className="h-10"
                                />
                              </div>

                              <div className="space-y-2">
                                <Label className="font-medium">Start Date *</Label>
                                <Input
                                  type="date"
                                  value={recurringStartDate}
                                  onChange={(e) => setRecurringStartDate(e.target.value)}
                                  min={new Date().toISOString().split('T')[0]}
                                  className="h-10"
                                />
                              </div>
                            </div>

                            <div className="bg-white rounded p-3 text-sm space-y-1 border">
                              <div className="font-semibold text-blue-700">Summary:</div>
                              <div className="flex justify-between">
                                <span>Total Payments:</span>
                                <span className="font-medium">{numberOfPayments} × {recurringPeriod}</span>
                              </div>
                              <div className="flex justify-between">
                                <span>Total Amount:</span>
                                <span className="font-bold text-blue-700">₹{(approvedAmount * numberOfPayments).toLocaleString('en-IN')}</span>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="space-y-3 mb-4">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-3">
                            <h3 className="font-semibold text-lg">Money Distribution Timeline</h3>
                            {(() => {
                              const total = distributionTimeline.reduce((sum, phase) => sum + (phase.percentage || 0), 0);
                              const isValid = total === 100;
                              return (
                                <div className={`text-xs font-medium px-2.5 py-1 rounded-md border ${isValid ? 'bg-green-50 text-green-700 border-green-200' : 'bg-red-50 text-red-700 border-red-200'}`}>
                                  {total}% {isValid ? '✓' : '(Need 100%)'}
                                </div>
                              );
                            })()}
                          </div>
                          <div className="flex gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={addDistributionPhase}
                            >
                              <Plus className="mr-2 h-4 w-4" />
                              Add Phase
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={loadSchemeDefaults}
                            >
                              Load Scheme Defaults
                            </Button>
                          </div>
                        </div>
                      </div>
                      <div className="space-y-3 mb-4">
                        {distributionTimeline.map((phase, index) => (
                          <div key={phase.id} className="flex gap-2 items-start">
                            <div className="flex-1 grid grid-cols-4 gap-2">
                              <Input
                                placeholder="Phase name"
                                value={phase.phase}
                                onChange={(e) => updateDistributionPhase(phase.id, 'phase', e.target.value)}
                              />
                              <Input
                                type="number"
                                placeholder="Percentage"
                                value={phase.percentage || ''}
                                onChange={(e) => updateDistributionPhase(phase.id, 'percentage', parseInt(e.target.value) || 0)}
                              />
                              <div className="flex items-center px-3 border rounded-md bg-muted text-sm">
                                ₹{Math.round(approvedAmount * ((phase.percentage || 0) / 100)).toLocaleString('en-IN')}
                              </div>
                              <Input
                                type="date"
                                value={phase.date}
                                onChange={(e) => updateDistributionPhase(phase.id, 'date', e.target.value)}
                              />
                            </div>
                            {distributionTimeline.length > 1 && (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => removeDistributionPhase(phase.id)}
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            )}
                          </div>
                        ))}
                      </div>

                      {/* Forward to Committee Option */}
                      <div className="flex items-start space-x-3 rounded-lg border p-4 bg-blue-50/50 mt-4">
                        <Checkbox
                          id="forwardToCommittee"
                          checked={forwardToCommittee}
                          onCheckedChange={(checked) => setForwardToCommittee(checked as boolean)}
                        />
                        <div className="grid gap-1.5 leading-none">
                          <label
                            htmlFor="forwardToCommittee"
                            className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70 cursor-pointer"
                          >
                            Forward to Committee Approval
                          </label>
                          <p className="text-sm text-muted-foreground">
                            Send this application to committee for final approval decision instead of approving directly
                          </p>
                        </div>
                      </div>
                    </>
                  )}

                  {(showAction === "approve" || showAction === "reject") && (
                    <div className="space-y-2">
                      <Label htmlFor="remarks">
                        {showAction === "approve" 
                          ? (forwardToCommittee ? "Interview Report for Committee" : "Approval Comments") 
                          : "Rejection Reason"}
                        <span className="text-destructive"> *</span>
                      </Label>
                      <div className="relative">
                        <Textarea
                          id="remarks"
                          placeholder={
                            showAction === "approve" 
                              ? (forwardToCommittee 
                                  ? "Enter detailed interview report for committee review..." 
                                  : "Enter approval comments...") 
                              : "Enter reason for rejection..."
                          }
                          value={remarks}
                          onChange={(e) => setRemarks(e.target.value)}
                          rows={forwardToCommittee ? 6 : 4}
                          className="pr-12"
                        />
                        <div className="absolute right-2 top-2">
                          <VoiceToTextButton
                            onTranscript={(text) => setRemarks(prev => prev ? prev + ' ' + text : text)}
                            size="icon"
                            className="h-8 w-8"
                          />
                        </div>
                      </div>
                      {showAction === "approve" && forwardToCommittee && (
                        <p className="text-xs text-muted-foreground">
                          Provide a comprehensive report of the interview for committee members to review.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              ) : (
              <div className="p-6 space-y-6">
              <>
              <ApplicationHoldBanner application={application} />

              {/* Duplicate Warning */}
              {application.duplicateInfo?.isDuplicate && (
                <div className="rounded-lg border border-orange-300 bg-orange-50 p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-orange-700 font-semibold">
                      <AlertTriangle className="h-5 w-5 shrink-0" />
                      Possible Duplicate Application
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      className="text-orange-700 border-orange-300 hover:bg-orange-100 text-xs"
                      onClick={handleRecheckDuplicates}
                      disabled={recheckingDuplicates}
                    >
                      {recheckingDuplicates ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : 'Re-check'}
                    </Button>
                  </div>
                  <p className="text-sm text-orange-700">
                    This application may be a duplicate. Matched on the following fields:
                  </p>
                  <ul className="space-y-1">
                    {application.duplicateInfo.matchedFields?.map((mf: any, idx: number) => (
                      <li key={idx} className="text-sm text-orange-800 flex gap-2">
                        <span className="font-medium">{mf.fieldLabel || mf.fieldType}:</span>
                        <span>
                          {mf.matchedApplicationIds?.length} other application(s) —&nbsp;
                          {mf.matchedApplicationIds?.slice(0, 3).join(', ')}
                          {mf.matchedApplicationIds?.length > 3 ? ` +${mf.matchedApplicationIds.length - 3} more` : ''}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <p className="text-xs text-orange-600 mt-1">Review and manually decide whether to approve or reject.</p>
                </div>
              )}
              {/* Basic Information */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <User className="h-5 w-5" />
                    Basic Information
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="text-sm font-medium text-muted-foreground">Application Number</label>
                      <p className="text-sm font-mono">{application.applicationNumber}</p>
                    </div>
                    <div>
                      <label className="text-sm font-medium text-muted-foreground">Status</label>
                      <div className="mt-1 flex items-center gap-2 flex-wrap">
                        <Badge className={getStatusColor(application.status)}>
                          {application.status.replace('_', ' ').toUpperCase()}
                        </Badge>
                        {/* Sync Status button — visible when application is stuck in pending/under_review
                            but stages may have progressed further */}
                        {['pending', 'under_review', 'interview_completed'].includes(application.status) && (
                          <SyncStatusButton
                            applicationId={application._id}
                            onSynced={() => fetchApplicationDetails()}
                          />
                        )}
                      </div>
                    </div>
                    <div>
                      <label className="text-sm font-medium text-muted-foreground">Beneficiary</label>
                      <p className="text-sm">{application.beneficiary?.name || 'N/A'}</p>
                      <p className="text-xs text-muted-foreground">{application.beneficiary?.phone || ''}</p>
                    </div>
                    <div>
                      <label className="text-sm font-medium text-muted-foreground">Scheme</label>
                      <p className="text-sm">{application.scheme?.name || 'N/A'}</p>
                      <p className="text-xs text-muted-foreground">{application.scheme?.code || ''}</p>
                    </div>
                    <div>
                      <label className="text-sm font-medium text-muted-foreground">Project</label>
                      <p className="text-sm">{application.project?.name || 'N/A'}</p>
                    </div>
                    <div>
                      <label className="text-sm font-medium text-muted-foreground">Submitted Date</label>
                      <p className="text-sm">{new Date(application.createdAt).toLocaleDateString()}</p>
                    </div>
                    {application.beneficiary?.profile?.gender && (
                      <div>
                        <label className="text-sm font-medium text-muted-foreground">Gender</label>
                        <p className="text-sm capitalize">{application.beneficiary.profile.gender}</p>
                      </div>
                    )}
                    {application.beneficiary?.profile?.dateOfBirth && (
                      <div>
                        <label className="text-sm font-medium text-muted-foreground">Date of Birth</label>
                        <p className="text-sm">{new Date(application.beneficiary.profile.dateOfBirth).toLocaleDateString()}</p>
                      </div>
                    )}
                    {application.beneficiary?.profile?.address && (
                      <>
                        {application.beneficiary.profile.address.street && (
                          <div className="md:col-span-2">
                            <label className="text-sm font-medium text-muted-foreground">Address</label>
                            <p className="text-sm">{application.beneficiary.profile.address.street}</p>
                          </div>
                        )}
                        {application.beneficiary.profile.address.pincode && (
                          <div>
                            <label className="text-sm font-medium text-muted-foreground">Pincode</label>
                            <p className="text-sm">{application.beneficiary.profile.address.pincode}</p>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </CardContent>
              </Card>

              {/* Location Information */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2">
                      <MapPin className="h-5 w-5" />
                      Application Location
                    </span>
                    {canTransfer && (
                      <Button size="sm" variant="outline" onClick={() => setShowTransferModal(true)}>
                        <ArrowRightLeft className="h-4 w-4 mr-1" />
                        Transfer Application
                      </Button>
                    )}
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                    <div>
                      <label className="text-sm font-medium text-muted-foreground">State</label>
                      <p className="text-sm">{application.state?.name || 'N/A'}</p>
                    </div>
                    <div>
                      <label className="text-sm font-medium text-muted-foreground">District</label>
                      <p className="text-sm">{application.district?.name || 'N/A'}</p>
                    </div>
                    <div>
                      <label className="text-sm font-medium text-muted-foreground">Area</label>
                      <p className="text-sm">{application.area?.name || 'N/A'}</p>
                    </div>
                    <div>
                      <label className="text-sm font-medium text-muted-foreground">Unit</label>
                      <p className="text-sm">{application.unit?.name || 'N/A'}</p>
                    </div>
                  </div>

                  {/* Reference (original) location + transfer trail — only shown once transferred */}
                  {application.originalLocation?.capturedAt && (
                    <div className="rounded-lg border border-blue-200 bg-blue-50/50 p-3 space-y-2">
                      <div className="flex items-center gap-2 text-sm font-semibold text-blue-800">
                        <ArrowRightLeft className="h-4 w-4" />
                        Transfer History
                      </div>
                      <div className="text-xs text-muted-foreground">
                        <span className="font-medium text-foreground">Reference (original) location:</span>{' '}
                        {[
                          application.originalLocation?.district?.name,
                          application.originalLocation?.area?.name,
                          application.originalLocation?.unit?.name,
                        ].filter(Boolean).join(' › ') || 'N/A'}
                      </div>
                      {Array.isArray(application.locationChangeHistory) && application.locationChangeHistory.length > 0 && (
                        <ul className="space-y-1.5">
                          {application.locationChangeHistory.map((h: any, idx: number) => {
                            const from = [h.previousDistrict?.name, h.previousArea?.name, h.previousUnit?.name].filter(Boolean).join(' › ');
                            const to = [h.newDistrict?.name, h.newArea?.name, h.newUnit?.name].filter(Boolean).join(' › ');
                            return (
                              <li key={idx} className="text-xs text-blue-900 flex flex-wrap items-center gap-1">
                                <span className="font-medium">{from || 'N/A'}</span>
                                <ArrowRightLeft className="h-3 w-3 shrink-0" />
                                <span className="font-medium">{to || 'N/A'}</span>
                                <span className="text-muted-foreground">
                                  — {h.changedBy?.name || 'Admin'}{h.changedBy?.role ? ` (${h.changedBy.role})` : ''}
                                  {h.changedAt ? `, ${new Date(h.changedAt).toLocaleDateString()}` : ''}
                                  {h.reason ? ` · ${h.reason}` : ''}
                                </span>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Financial Information */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <IndianRupee className="h-5 w-5" />
                    Financial Details
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="p-3 rounded-lg bg-muted/50">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-sm font-medium text-muted-foreground">Requested Amount</label>
                        {canEditRequestedAmount && !editingRequestedAmount && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-6 px-2 text-xs text-muted-foreground hover:text-foreground"
                            onClick={startEditingRequestedAmount}
                            title="Edit requested amount"
                          >
                            <Pencil className="h-3 w-3 mr-1" />
                            Edit
                          </Button>
                        )}
                      </div>
                      {editingRequestedAmount ? (
                        <div className="flex items-center gap-2 mt-1">
                          <Input
                            type="number"
                            min={1}
                            value={requestedAmountDraft}
                            onChange={(e) => setRequestedAmountDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') saveRequestedAmount();
                              if (e.key === 'Escape') setEditingRequestedAmount(false);
                            }}
                            disabled={savingRequestedAmount}
                            className="h-8 text-base font-semibold"
                            autoFocus
                          />
                          <Button size="sm" className="h-8 px-2" onClick={saveRequestedAmount} disabled={savingRequestedAmount}>
                            {savingRequestedAmount ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-8 px-2"
                            onClick={() => setEditingRequestedAmount(false)}
                            disabled={savingRequestedAmount}
                          >
                            <X className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      ) : (
                        <p className="text-lg font-semibold">₹{application.requestedAmount?.toLocaleString('en-IN') || '0'}</p>
                      )}
                    </div>
                    <div className="p-3 rounded-lg bg-green-50 border border-green-100">
                      <label className="text-sm font-medium text-muted-foreground">Approved Amount</label>
                      <p className={`text-lg font-semibold ${application.approvedAmount > 0 ? 'text-green-600' : 'text-muted-foreground'}`}>
                        ₹{(application.approvedAmount ?? 0).toLocaleString('en-IN')}
                      </p>
                    </div>
                    {application.disbursedAmount != null ? (
                      <div className="p-3 rounded-lg bg-blue-50 border border-blue-100">
                        <label className="text-sm font-medium text-muted-foreground">Disbursed Amount</label>
                        <p className="text-lg font-semibold text-blue-600">₹{application.disbursedAmount.toLocaleString('en-IN')}</p>
                      </div>
                    ) : (application.currentStage || application.status) ? (
                      <div className="p-3 rounded-lg bg-blue-50 border border-blue-100">
                        <label className="text-sm font-medium text-muted-foreground">Current Stage</label>
                        <p className="text-sm font-semibold text-blue-900 mt-1">
                          {application.currentStage || 
                           (application.status === 'pending' ? 'Pending Review' :
                            application.status === 'under_review' ? 'Under Review' :
                            application.status === 'approved' ? 'Approved' :
                            application.status === 'rejected' ? 'Rejected' :
                            application.status === 'field_verification' ? 'Field Verification' :
                            application.status === 'interview_scheduled' ? 'Interview Scheduled' :
                            application.status === 'pending_committee_approval' ? 'Pending Committee Approval' :
                            application.status === 'committee_approved' ? 'Committee Approved' :
                            application.status === 'completed' ? 'Completed' :
                            application.status?.replace(/_/g, ' ').replace(/\b\w/g, (l: string) => l.toUpperCase()))}
                        </p>
                      </div>
                    ) : null}
                  </div>

                  {/* Distribution Timeline Breakdown in Financial Details */}
                  {application.distributionTimeline && application.distributionTimeline.length > 0 && (
                    <div className="border-t pt-3 mt-2">
                      <label className="text-sm font-medium text-muted-foreground mb-2 block">Distribution Breakdown</label>
                      <div className="space-y-2">
                        {application.distributionTimeline.map((timeline: any, index: number) => {
                          const amount = (application.approvedAmount > 0 && timeline.percentage > 0)
                            ? Math.round(application.approvedAmount * timeline.percentage / 100)
                            : (timeline.amount > 0 && application.approvedAmount !== 0)
                              ? timeline.amount
                              : 0;
                          return (
                            <div key={index} className="flex items-center justify-between py-1.5 px-3 rounded bg-muted/30">
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-medium text-muted-foreground w-5">{index + 1}.</span>
                                <span className="text-sm">{timeline.description || `Phase ${index + 1}`}</span>
                              </div>
                              <div className="flex items-center gap-3">
                                <span className="text-sm font-semibold text-green-600">₹{amount.toLocaleString('en-IN')}</span>
                                <Badge variant="outline" className="text-xs">{timeline.percentage}%</Badge>
                              </div>
                            </div>
                          );
                        })}
                        <div className="flex items-center justify-between py-1.5 px-3 rounded bg-primary/5 border border-primary/10 font-semibold">
                          <span className="text-sm">Total</span>
                          <span className="text-sm text-primary">
                            ₹{application.distributionTimeline.reduce((sum: number, t: any) => {
                              const amt = (application.approvedAmount > 0 && t.percentage > 0) ? Math.round(application.approvedAmount * t.percentage / 100) : ((t.amount > 0 && application.approvedAmount !== 0) ? t.amount : 0);
                              return sum + amt;
                            }, 0).toLocaleString('en-IN')}
                            {' '}({application.distributionTimeline.reduce((sum: number, t: any) => sum + (t.percentage || 0), 0)}%)
                          </span>
                        </div>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Payment Records */}
              {payments && payments.length > 0 && (
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <IndianRupee className="h-5 w-5" />
                      Payment Records
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-3">
                      {payments.map((payment: any, index: number) => {
                        const statusConfig = getPaymentStatusConfig(payment);
                        const dueDate = payment.timeline?.expectedCompletionDate ? 
                          new Date(payment.timeline.expectedCompletionDate).toLocaleDateString() : 'Not set';
                        const completedDate = payment.timeline?.completedAt ?
                          new Date(payment.timeline.completedAt).toLocaleDateString() : null;
                        
                        // Check if previous installment is completed
                        const installmentNumber = payment.installment?.number || index + 1;
                        const isPreviousCompleted = installmentNumber === 1 || 
                          (index > 0 && payments[index - 1]?.status === 'completed');
                        
                        // Check if payment date has arrived
                        const paymentDueDate = payment.timeline?.expectedCompletionDate ? 
                          new Date(payment.timeline.expectedCompletionDate) : null;
                        const today = new Date();
                        today.setHours(0, 0, 0, 0);
                        const isPaymentDateReached = !paymentDueDate || paymentDueDate <= today;
                        
                        // Can process payment only if previous is completed AND payment date has arrived
                        const canProcessPayment = isPreviousCompleted && isPaymentDateReached;
                        
                        return (
                          <div key={payment._id} className="border rounded-lg p-4 hover:shadow-sm transition-shadow">
                            <div className="flex items-start justify-between gap-4">
                              <div className="flex-1 space-y-2">
                                <div className="flex items-center gap-2">
                                  <span className="font-semibold">
                                    Installment {payment.installment?.number || index + 1}/{payment.installment?.totalInstallments || payments.length}
                                  </span>
                                  <span className="text-sm text-muted-foreground">
                                    {payment.installment?.description}
                                  </span>
                                </div>
                                
                                <div className="grid grid-cols-2 gap-2 text-sm">
                                  <div>
                                    <span className="text-muted-foreground">Amount: </span>
                                    <span className="font-medium">₹{payment.amount?.toLocaleString()}</span>
                                  </div>
                                  <div>
                                    <span className="text-muted-foreground">Payment #: </span>
                                    <span className="font-mono text-xs">{payment.paymentNumber}</span>
                                  </div>
                                  <div>
                                    <span className="text-muted-foreground">Due Date: </span>
                                    <span>{dueDate}</span>
                                  </div>
                                  {completedDate && (
                                    <div>
                                      <span className="text-muted-foreground">Completed: </span>
                                      <span>{completedDate}</span>
                                    </div>
                                  )}
                                </div>
                                
                                {/* Show restriction messages */}
                                {payment.status === 'pending' && !canProcessPayment && (
                                  <div className="mt-2 text-xs text-muted-foreground">
                                    {!isPreviousCompleted && (
                                      <p className="text-orange-600">⚠️ Complete previous installment first</p>
                                    )}
                                    {isPreviousCompleted && !isPaymentDateReached && (
                                      <p className="text-blue-600">📅 Payment available from {dueDate}</p>
                                    )}
                                  </div>
                                )}
                              </div>
                              
                              <div className="flex flex-col gap-2 items-end">
                                <Badge variant="outline" className={statusConfig.color}>
                                  {statusConfig.label}
                                </Badge>
                                
                                {/* Quick Actions */}
                                {payment.status === 'pending' && canProcessPayment && (
                                  <Button 
                                    size="sm" 
                                    variant="outline"
                                    onClick={() => {
                                      window.location.href = `/payments/all?paymentId=${payment._id}`;
                                    }}
                                  >
                                    Process Payment
                                  </Button>
                                )}
                                {payment.status === 'processing' && (
                                  <Button 
                                    size="sm" 
                                    variant="outline"
                                    onClick={() => {
                                      window.location.href = `/payments/all?paymentId=${payment._id}`;
                                    }}
                                  >
                                    View Details
                                  </Button>
                                )}
                                {payment.status === 'completed' && (
                                  <Button 
                                    size="sm" 
                                    variant="ghost"
                                    onClick={() => {
                                      window.open(`/api/payments/${payment._id}/receipt`, '_blank');
                                    }}
                                  >
                                    <Download className="h-4 w-4 mr-2" />
                                    Receipt
                                  </Button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    
                    {/* Summary */}
                    <Separator className="my-4" />
                    <div className="space-y-2">
                      <div className="flex justify-between items-center text-sm">
                        <span className="text-muted-foreground">Total Installments:</span>
                        <span className="font-semibold">{payments.length}</span>
                      </div>
                      <div className="flex justify-between items-center text-sm">
                        <span className="text-muted-foreground">Total Amount:</span>
                        <span className="font-semibold text-lg">
                          ₹{payments.reduce((sum: number, p: any) => sum + (p.amount || 0), 0).toLocaleString()}
                        </span>
                      </div>
                      <div className="flex justify-between items-center text-sm">
                        <span className="text-muted-foreground">Completed:</span>
                        <span className="font-medium text-green-700">
                          {payments.filter((p: any) => p.status === 'completed').length}/{payments.length}
                        </span>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Eligibility Score Display */}
              {application.eligibilityScore && application.eligibilityScore.maxPoints > 0 && (
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="flex items-center gap-2">
                      <div className="flex items-center gap-2">
                        <span className="text-lg">🎯</span>
                        Eligibility Score
                      </div>
                      {application.eligibilityScore.autoRejected && (
                        <Badge variant="destructive" className="ml-auto text-xs">
                          Auto-Rejected
                        </Badge>
                      )}
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-4">
                      {/* Score Summary */}
                      <div className="flex items-center gap-6 p-4 rounded-lg bg-muted/50">
                        {/* Circular Progress */}
                        <div className="relative w-20 h-20 flex-shrink-0">
                          <svg className="w-20 h-20 -rotate-90" viewBox="0 0 80 80">
                            <circle cx="40" cy="40" r="35" fill="none" stroke="#e5e7eb" strokeWidth="6" />
                            <circle
                              cx="40" cy="40" r="35" fill="none"
                              stroke={application.eligibilityScore.percentage >= 70 ? '#22c55e' : application.eligibilityScore.percentage >= 40 ? '#eab308' : '#ef4444'}
                              strokeWidth="6"
                              strokeDasharray={`${(application.eligibilityScore.percentage / 100) * 220} 220`}
                              strokeLinecap="round"
                            />
                          </svg>
                          <div className="absolute inset-0 flex items-center justify-center">
                            <span className={`text-lg font-bold ${application.eligibilityScore.percentage >= 70 ? 'text-green-600' : application.eligibilityScore.percentage >= 40 ? 'text-yellow-600' : 'text-red-600'}`}>
                              {application.eligibilityScore.percentage}%
                            </span>
                          </div>
                        </div>

                        <div className="flex-1 space-y-2">
                          <div className="flex justify-between text-sm">
                            <span className="text-muted-foreground">Points Earned:</span>
                            <span className="font-semibold">{application.eligibilityScore.totalPoints} / {application.eligibilityScore.maxPoints}</span>
                          </div>
                          {application.eligibilityScore.threshold > 0 && (
                            <div className="flex justify-between text-sm">
                              <span className="text-muted-foreground">Threshold:</span>
                              <span className={`font-semibold ${application.eligibilityScore.meetsThreshold ? 'text-green-600' : 'text-red-600'}`}>
                                {application.eligibilityScore.threshold}% — {application.eligibilityScore.meetsThreshold ? 'Met' : 'Not Met'}
                              </span>
                            </div>
                          )}
                          {application.eligibilityScore.calculatedAt && (
                            <div className="flex justify-between text-sm">
                              <span className="text-muted-foreground">Calculated:</span>
                              <span className="text-xs">{new Date(application.eligibilityScore.calculatedAt).toLocaleString()}</span>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Field-level Score Breakdown */}
                      {application.eligibilityScore.fieldScores && application.eligibilityScore.fieldScores.length > 0 && (
                        <div className="space-y-2">
                          <h4 className="text-sm font-semibold text-muted-foreground">Score Breakdown</h4>
                          <div className="border rounded-lg overflow-hidden">
                            <table className="w-full text-sm">
                              <thead>
                                <tr className="bg-muted text-left">
                                  <th className="p-2 font-medium">Field</th>
                                  <th className="p-2 font-medium">Answer</th>
                                  <th className="p-2 font-medium text-right">Points</th>
                                  <th className="p-2 font-medium">Rule Applied</th>
                                </tr>
                              </thead>
                              <tbody>
                                {application.eligibilityScore.fieldScores.map((fs: any, idx: number) => (
                                  <tr key={idx} className="border-t">
                                    <td className="p-2 font-medium">{fs.fieldLabel}</td>
                                    <td className="p-2 text-muted-foreground max-w-[200px] truncate">
                                      {fs.answerValue !== null && fs.answerValue !== undefined
                                        ? (typeof fs.answerValue === 'object' 
                                            ? (Array.isArray(fs.answerValue) ? fs.answerValue.join(', ') : JSON.stringify(fs.answerValue))
                                            : String(fs.answerValue))
                                        : 'N/A'}
                                    </td>
                                    <td className="p-2 text-right">
                                      <span className={`font-semibold ${fs.earnedPoints > 0 ? 'text-green-600' : 'text-muted-foreground'}`}>
                                        {fs.earnedPoints}
                                      </span>
                                      <span className="text-muted-foreground"> / {fs.maxPoints}</span>
                                    </td>
                                    <td className="p-2 text-xs text-muted-foreground">{fs.appliedRule}</td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Form Data - The Complete Submission */}
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <FileText className="h-5 w-5" />
                    Custom Form Data
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {renderFormData(application.formData)}
                </CardContent>
              </Card>

              {/* Field Verification & Application Stages */}
              {/* Approvals - Compact view */}
              {application.applicationStages && application.applicationStages.length > 0 && (
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="flex items-center gap-2 text-base">
                      <FileText className="h-4 w-4" />
                      Approvals
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="pt-0">
                    <div className="space-y-2">
                      {(() => {
                        // ── Hierarchical stage visibility (frontend guard) ──────────────────
                        // Backend already filters, but apply here too for safety.
                        const roleVisibility: Record<string, string[] | null> = {
                          super_admin:    null,
                          state_admin:    null,
                          district_admin: ['district_admin', 'area_admin', 'area_president', 'unit_admin'],
                          area_admin:     ['area_admin', 'area_president', 'unit_admin'],
                          area_president: ['area_president', 'area_admin', 'unit_admin'],
                          unit_admin:     ['unit_admin'],
                        };
                        const visibleRoles = user?.role ? roleVisibility[user.role] : null;

                        const filteredStages = (application.applicationStages as any[]).filter((stage: any) => {
                          if (!visibleRoles) return true; // super/state admin see all
                          const allowed: string[] = stage.allowedRoles || [];
                          if (allowed.length === 0) return true; // legacy: no restriction
                          return allowed.some((r: string) => visibleRoles.includes(r));
                        });

                        // ── Sort: current stage first, then rest by order ──────────────────
                        const currentStageName = application.currentStage;
                        const sorted = [...filteredStages].sort((a: any, b: any) => {
                          const aIsCurrent = a.name === currentStageName;
                          const bIsCurrent = b.name === currentStageName;
                          if (aIsCurrent && !bIsCurrent) return -1;
                          if (!aIsCurrent && bIsCurrent) return 1;
                          return a.order - b.order;
                        });

                        return sorted.map((stage: any, index: number) => {
                          const isCurrentStage = stage.name === currentStageName;
                          // Get all history entries for this stage
                          const stageHistoryEntries = application.stageHistory?.filter(
                            (h: any) => h.stageName === stage.name
                          ) || [];
                          
                          return (
                            <div
                              key={stage._id || index}
                              className={`border rounded p-3 bg-card ${
                                isCurrentStage
                                  ? 'border-blue-500 ring-2 ring-blue-500/20 bg-blue-50/30'
                                  : ''
                              }`}
                            >
                              {/* Current stage label */}
                              {isCurrentStage && (
                                <div className="flex items-center gap-1.5 mb-2">
                                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 bg-blue-100 border border-blue-300 rounded-full px-2 py-0.5">
                                    <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse inline-block" />
                                    Current Stage
                                  </span>
                                </div>
                              )}
                              <StageItem
                                stage={stage}
                                applicationId={application._id}
                                showAction={!!showAction}
                                onUpdate={fetchApplicationDetails}
                                userRole={user?.role}
                                userId={user?.id}
                                isApplicationRejected={application.status === 'rejected'}
                                isApplicationOnHold={application.status === 'on_hold'}
                              />
                              
                              {/* Update History - Compact */}
                              {stageHistoryEntries.length > 0 && (
                                <div className="mt-2 pt-2 border-t">
                                  <div className="flex items-center gap-1 mb-1.5">
                                    <Calendar className="h-3 w-3 text-muted-foreground" />
                                    <span className="text-xs font-medium text-muted-foreground">History</span>
                                  </div>
                                  <div className="space-y-1.5">
                                    {stageHistoryEntries
                                      .sort((a: any, b: any) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
                                      .map((history: any, hIndex: number) => (
                                      <div key={hIndex} className="bg-muted/30 p-2 rounded text-xs">
                                        <div className="flex items-center justify-between">
                                          <Badge variant="outline" className="text-xs py-0 h-5">
                                            {history.status.replace('_', ' ').toUpperCase()}
                                          </Badge>
                                          <span className="text-muted-foreground">
                                            {new Date(history.timestamp).toLocaleDateString()} {new Date(history.timestamp).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}
                                          </span>
                                        </div>
                                        {history.notes && (
                                          <p className="text-muted-foreground mt-1 italic">"{history.notes}"</p>
                                        )}
                                        {history.updatedBy && (
                                          <p className="text-muted-foreground mt-0.5">
                                            By: <span className="font-medium">{history.updatedBy.name || 'System'}</span>
                                          </p>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        });
                      })()}
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Interview Information - Only show if scheme requires interview */}
              {application.scheme?.applicationSettings?.requiresInterview && application.interview && (
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Calendar className="h-5 w-5" />
                      Interview Details
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="text-sm font-medium text-muted-foreground">Type</label>
                        <p className="text-sm capitalize">{application.interview.type || 'N/A'}</p>
                      </div>
                      <div>
                        <label className="text-sm font-medium text-muted-foreground">Result</label>
                        <Badge variant="outline" className="mt-1">
                          {application.interview.result || 'Pending'}
                        </Badge>
                      </div>
                      {application.interview.scheduledDate && (
                        <div>
                          <label className="text-sm font-medium text-muted-foreground">Scheduled Date</label>
                          <p className="text-sm">{new Date(application.interview.scheduledDate).toLocaleString()}</p>
                        </div>
                      )}
                      {application.interview.location && (
                        <div>
                          <label className="text-sm font-medium text-muted-foreground">Location</label>
                          <p className="text-sm">{application.interview.location}</p>
                        </div>
                      )}
                      {application.interview.interviewers && application.interview.interviewers.length > 0 && (
                        <div className="md:col-span-2">
                          <label className="text-sm font-medium text-muted-foreground">Interviewers</label>
                          <div className="flex flex-wrap gap-2 mt-1">
                            {application.interview.interviewers.map((interviewer: any, idx: number) => (
                              <Badge key={idx} variant="secondary">
                                {interviewer.name || interviewer}
                              </Badge>
                            ))}
                          </div>
                        </div>
                      )}
                      {application.interview.notes && (
                        <div className="md:col-span-2">
                          <label className="text-sm font-medium text-muted-foreground">Notes</label>
                          <p className="text-sm bg-muted p-2 rounded-md mt-1">{application.interview.notes}</p>
                        </div>
                      )}
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Documents */}
              {application.documents && application.documents.length > 0 && (
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Download className="h-5 w-5" />
                      Documents
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-2">
                      {application.documents.map((doc: any, index: number) => (
                        <div key={index} className="flex items-center justify-between p-3 bg-muted rounded-md">
                          <div className="flex items-center gap-3">
                            <FileText className="h-4 w-4 text-muted-foreground" />
                            <div>
                              <p className="text-sm font-medium">{doc.name || `Document ${index + 1}`}</p>
                              <p className="text-xs text-muted-foreground">{doc.type || 'Unknown type'}</p>
                            </div>
                          </div>
                          <div className="flex gap-2">
                            {doc.url && (
                              <>
                                <Button variant="outline" size="sm" asChild>
                                  <a href={doc.url} target="_blank" rel="noopener noreferrer">
                                    <Eye className="h-4 w-4 mr-1" />
                                    View
                                  </a>
                                </Button>
                                <Button variant="outline" size="sm" asChild>
                                  <a href={doc.url} download>
                                    <Download className="h-4 w-4 mr-1" />
                                    Download
                                  </a>
                                </Button>
                              </>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Status History */}
              {application.statusHistory && application.statusHistory.length > 0 && (
                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2">
                      <Calendar className="h-5 w-5" />
                      Status History
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    <div className="space-y-3">
                      {application.statusHistory.map((history: any, index: number) => (
                        <div key={index} className="flex gap-3 pb-3 border-b last:border-0">
                          <div className={`w-2 h-2 rounded-full mt-2 ${getStatusColor(history.status)}`}></div>
                          <div className="flex-1">
                            <div className="flex items-center justify-between">
                              <Badge variant="outline" className="text-xs">
                                {history.status.replace('_', ' ').toUpperCase()}
                              </Badge>
                              <span className="text-xs text-muted-foreground">
                                {new Date(history.timestamp).toLocaleString()}
                              </span>
                            </div>
                            {history.comment && (
                              <p className="text-sm text-muted-foreground mt-1">{history.comment}</p>
                            )}
                            {history.updatedBy && (
                              <p className="text-xs text-muted-foreground mt-1">
                                By: {history.updatedBy.name || 'System'}
                              </p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </CardContent>
                </Card>
              )}
              </>
              </div>
              )}
            </>
          ) : (
            <div className="text-center py-12">
              <p className="text-muted-foreground">No application data available</p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className={`${showAction === "revert" ? "block p-4 bg-gray-50/50" : "flex flex-wrap items-center justify-between gap-3 p-6"} border-t transition-all duration-300`}>
          {showAction !== "revert" && (
            <div className="flex flex-wrap items-center gap-2">
              <Button variant="outline" onClick={() => {
                if (showAction) {
                  setShowAction(null);
                  setRemarks("");
                } else {
                  onClose();
                }
              }}>
                {showAction ? "Cancel" : "Close"}
              </Button>
              {application && !showAction && (
                <ApplicationWorkflowActions
                  application={application}
                  onChanged={() => { fetchApplicationDetails(); onActionComplete?.(); }}
                />
              )}
            </div>
          )}
          
          {application && !showAction && canApprove && (
            ['pending', 'under_review', 'field_verification', 'interview_scheduled', 'interview_completed'].includes(application.status)
          ) && (
            <div className="flex gap-3">
              {/* Approve: only when interview conditions are satisfied */}
              {(application.status === 'interview_scheduled' || 
                application.status === 'interview_completed' ||
                (['pending', 'under_review', 'field_verification'].includes(application.status) && 
                 !application.scheme?.applicationSettings?.requiresInterview)) && (
                <Button 
                  className="bg-green-600 hover:bg-green-700"
                  onClick={() => {
                    setShowAction("approve");
                    // Auto-load scheme defaults when approve is clicked
                    if (application?.scheme?.distributionTimeline && application.scheme.distributionTimeline.length > 0) {
                      const schemeDefaults = application.scheme.distributionTimeline.map((item: any, index: number) => ({
                        id: index + 1,
                        phase: item.description || `Phase ${index + 1}`,
                        percentage: item.percentage || 0,
                        date: calculateDate(item.daysFromApproval || 0)
                      }));
                      setDistributionTimeline(schemeDefaults);
                    }
                  }}
                >
                  <CheckCircle className="mr-2 h-4 w-4" />
                  Approve Application
                </Button>
              )}
              {/* Reject: always available for any non-terminal status */}
              <Button 
                variant="destructive"
                onClick={() => setShowAction("reject")}
              >
                <XCircle className="mr-2 h-4 w-4" />
                Reject Application
              </Button>
            </div>
          )}

          {/* Forward Back — shown independently for any non-terminal, non-first-stage application */}
          {application && !showAction && canApprove &&
            !['approved', 'rejected', 'completed', 'disbursed', 'cancelled', 'on_hold'].includes(application.status) &&
            (application.applicationStages?.filter((s: any) => s.status === 'completed').length ?? 0) > 0 && (
            <Button 
              className="bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white border-0"
              onClick={() => setShowAction("revert")}
            >
              <RotateCcw className="mr-2 h-4 w-4" />
              Forward Back
            </Button>
          )}

          {/* Revert Form */}
          {showAction === "revert" && application && (
            <div className="w-full space-y-4 p-5 rounded-xl border border-purple-200 bg-gradient-to-br from-purple-50 via-white to-indigo-50 shadow-lg relative overflow-hidden">
              {/* Decorative Background Icon */}
              <div className="absolute -right-4 -top-4 opacity-[0.03] pointer-events-none select-none">
                <RotateCcw className="w-64 h-64 text-purple-600" />
              </div>

              {/* Header */}
              <div className="flex items-center gap-3 pb-3 border-b border-purple-100/50 relative z-10">
                <div className="p-2.5 rounded-lg bg-gradient-to-br from-purple-100 to-indigo-100 shadow-sm border border-purple-200/50">
                  <RotateCcw className="h-5 w-5 text-purple-700" />
                </div>
                <div>
                  <h4 className="font-semibold text-base text-purple-900">Forward Application to Previous Stage</h4>
                  <p className="text-xs text-purple-600/80 mt-0.5 font-medium">Select a role to send this application back to for review</p>
                </div>
              </div>

              {/* Info banner */}
              {availableRevertRoles.length > 0 && availableRevertRoles.every((r: any) => r.userCount === 0) && (
                <div className="flex items-start gap-3 p-3 rounded-lg bg-amber-50 border border-amber-200">
                  <AlertTriangle className="h-5 w-5 text-amber-600 flex-shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-medium text-amber-900">No Users Available</p>
                    <p className="text-xs text-amber-700 mt-1">
                      No users are currently assigned to these roles. Please contact your administrator to assign users before reverting this application.
                    </p>
                  </div>
                </div>
              )}

              {/* Form Fields */}
              <div className="space-y-4 w-full">
                {/* Role Selection */}
                <div className="space-y-2 w-full">
                  <Label className="text-sm font-medium text-gray-700 flex items-center gap-2">
                    <User className="h-4 w-4 text-purple-600" />
                    Select Target Role
                  </Label>
                  <Select 
                    value={revertTargetRole} 
                    onValueChange={setRevertTargetRole}
                    disabled={loadingRevertRoles}
                  >
                    <SelectTrigger className="w-full h-11 border-purple-200 focus:ring-purple-500 focus:border-purple-500 bg-white">
                      <SelectValue placeholder={loadingRevertRoles ? "Loading available roles..." : "Choose a role to forward to..."} />
                    </SelectTrigger>
                    <SelectContent>
                      {loadingRevertRoles ? (
                        <SelectItem value="loading" disabled>
                          <div className="flex items-center gap-2">
                            <Loader2 className="h-4 w-4 animate-spin" />
                            Loading roles...
                          </div>
                        </SelectItem>
                      ) : availableRevertRoles.length === 0 ? (
                        <SelectItem value="none" disabled>
                          <div className="flex items-center gap-2 text-gray-500">
                            <AlertTriangle className="h-4 w-4" />
                            No roles available for this application
                          </div>
                        </SelectItem>
                      ) : availableRevertRoles.every((r: any) => r.userCount === 0) ? (
                        <SelectItem value="none" disabled>
                          <div className="flex items-center gap-2 text-amber-600">
                            <AlertTriangle className="h-4 w-4" />
                            No users found in any role
                          </div>
                        </SelectItem>
                      ) : (
                        availableRevertRoles
                          .filter((roleInfo: any) => roleInfo.userCount > 0)
                          .map((roleInfo: any) => (
                            <SelectItem key={roleInfo.role} value={roleInfo.role} className="cursor-pointer">
                              <div className="flex items-center justify-between gap-3 py-1">
                                <span className="font-medium">{roleInfo.displayName}</span>
                                <span className="text-xs bg-purple-100 text-purple-700 px-2 py-0.5 rounded-full">
                                  {roleInfo.userCount} user{roleInfo.userCount !== 1 ? 's' : ''}
                                </span>
                              </div>      
                            </SelectItem>
                          ))
                      )}
                    </SelectContent>
                  </Select>
                </div>

                {/* Reason Input */}
                <div className="space-y-2 w-full">
                  <Label className="text-sm font-medium text-gray-700 flex items-center gap-2">
                    <MessageSquare className="h-4 w-4 text-purple-600" />
                    Reason for Revert
                    <span className="text-red-500">*</span>
                  </Label>
                  <div className="relative w-full">
                    <Textarea
                      placeholder="Explain why this application needs to be sent back for review..."
                      value={remarks}
                      onChange={(e) => setRemarks(e.target.value)}
                      rows={3}
                      className="w-full border-purple-200 focus:ring-purple-500 focus:border-purple-500 resize-none bg-white pr-12"
                    />
                    <div className="absolute right-2 top-2">
                      <VoiceToTextButton
                        onTranscript={(text) => setRemarks(prev => prev ? prev + ' ' + text : text)}
                        size="icon"
                        className="h-8 w-8"
                      />
                    </div>
                  </div>
                  <p className="text-xs text-gray-500 flex items-center gap-1">
                    <span>💡</span>
                    Provide a clear reason so the reviewer understands what needs to be addressed
                  </p>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex gap-3 pt-2 w-full">
                <Button
                  size="lg"
                  variant="outline"
                  onClick={() => {
                    setShowAction(null);
                    setRemarks("");
                    setRevertTargetRole("");
                    setAvailableRevertRoles([]);
                  }}
                  disabled={processingAction}
                  className="flex-1 border-gray-300 hover:bg-gray-50"
                >
                  Cancel
                </Button>
                <Button
                  size="lg"
                  onClick={handleRevertApplication}
                  disabled={processingAction || !remarks.trim() || !revertTargetRole}
                  className="flex-1 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white shadow-md disabled:opacity-50"
                >
                  {processingAction ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Forwarding Application...
                    </>
                  ) : (
                    <>
                      <RotateCcw className="mr-2 h-4 w-4" />
                      Confirm & Forward
                    </>
                  )}
                </Button>
              </div>
            </div>
          )}

          {showAction && showAction !== "revert" && (
            <Button 
              className={showAction === "approve" ? "bg-green-600 hover:bg-green-700" : ""}
              variant={showAction === "reject" ? "destructive" : "default"}
              onClick={showAction === "approve" ? handleApproveApplication : handleRejectApplication}
              disabled={
                processingAction || 
                !remarks.trim() || 
                (showAction === "approve" && !forwardToCommittee && (!approvedAmount || approvedAmount <= 0)) ||
                (showAction === "approve" && !forwardToCommittee && 
                  distributionTimeline.reduce((sum, phase) => sum + (phase.percentage || 0), 0) !== 100)
              }
            >
              {processingAction ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Processing...
                </>
              ) : (
                <>
                  {showAction === "approve" ? <CheckCircle className="mr-2 h-4 w-4" /> : <XCircle className="mr-2 h-4 w-4" />}
                  {showAction === "approve" 
                    ? (forwardToCommittee ? "Forward to Committee" : "Confirm Approval")
                    : "Confirm Rejection"}
                </>
              )}
            </Button>
          )}
        </div>
      </div>
    </div>
    <TransferApplicationModal
      isOpen={showTransferModal}
      onClose={() => setShowTransferModal(false)}
      application={application}
      onTransferred={() => { setShowTransferModal(false); fetchApplicationDetails(); }}
    />
    <ApplicationEditModal
      isOpen={showEditModal}
      onClose={() => setShowEditModal(false)}
      application={application}
      formConfig={formConfig}
      onSaved={() => { fetchApplicationDetails(); onActionComplete?.(); }}
    />
    </>
  , document.body);
};
