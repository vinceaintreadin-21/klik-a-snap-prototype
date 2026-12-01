export type OperatorOrderStatus = "PROOFING" | "APPROVED" | "PRINTING" | "COMPLETED";

export interface OperatorOrder {
  id: number;
  school_name: string;
  batch_name: string;
  student_count: number;
  deadline?: string | null;
  status: OperatorOrderStatus | string;
  submitted_for_client_at?: string | null;
  revision_pending_count?: number;
  reviewed_count?: number;
  awaiting_review_count?: number;
}

export type ReviewStatus = "awaiting_review" | "revision_requested" | "reviewed" | "approved";

export interface DetailStudent {
  id: number;
  student_id: string;
  full_name: string;
  grade_level: string;
  section?: string;
  photo_status: string;
  original_photo_url?: string | null;
  processed_photo_url: string | null;
  processed_photo_back?: string | null;
  processed_photo_back_url?: string | null;
  is_approved: boolean;
  fail_reason: string;
  operator_reviewed_at?: string | null;
  client_revision_requested_at?: string | null;
  client_revision_resolved_at?: string | null;
  client_revision_reason?: string;
  client_revision_active?: boolean;
  review_status?: ReviewStatus;
}
 
export interface RevisionStudent {
  id: number;
  student_id: string;
  full_name: string;
  grade_level: string;
  photo_status: string;
  fail_reason: string;
  original_photo_url?: string | null;
  processed_photo_url?: string | null;
}
 
export interface CropBox {
  x: number;
  y: number;
  w: number;
  h: number;
}
