import type {
  HotspotKind,
  PlanFeature,
  SceneStatus,
  SubscriptionStatus,
  TourVisibility,
  UserRole,
} from './constants.js';
import type { View } from './schemas.js';

export interface PlanLimits {
  maxTours: number;
  maxScenesPerTour: number;
  /** Scenes (frames) across all of the user's tours. Absent = no overall cap. */
  maxTotalScenes?: number;
  maxUploadBytes: number;
}

/** Prepaid price for 3 or 12 months, in the smallest currency unit. The 1-month price is `priceMonthlyCents`. */
export type PlanTermPrices = { '3'?: number; '12'?: number };

/** "Original" prices shown struck through next to the selling price, per term (months). */
export type PlanListPrices = { '1'?: number; '3'?: number; '12'?: number };

export interface PlanDTO {
  key: string;
  name: string;
  description: string;
  priceMonthlyCents: number;
  termPrices: PlanTermPrices;
  /** Optional original prices; shown only where higher than the selling price. */
  listPrices: PlanListPrices;
  currency: string;
  limits: PlanLimits;
  features: PlanFeature[];
  isPublic: boolean;
  /** System plans (the trial) cannot be deleted. */
  isSystem: boolean;
  sortOrder: number;
}

export interface SubscriptionDTO {
  /** What the user gets right now (dates applied). */
  status: SubscriptionStatus;
  /** What is stored; differs from `status` once a trial or period has run out. */
  storedStatus: SubscriptionStatus;
  planName: string;
  trialEndsAt: string | null;
  currentPeriodEndsAt: string | null;
  /** Days until the trial / paid period ends, null if it never does. */
  daysLeft: number | null;
  /** False when the account is expired or suspended: content is read-only. */
  canEdit: boolean;
  requestedPlan: string | null;
  /** Term (months) the user asked for with the pending request. */
  requestedMonths: number | null;
}

export interface UserDTO {
  id: string;
  email: string;
  role: UserRole;
  plan: string;
  limits: PlanLimits;
  features: PlanFeature[];
  subscription: SubscriptionDTO;
  createdAt: string;
}

/** GET /plans and /subscription: the plans a user can pick from. */
export interface PlansResponse {
  plans: PlanDTO[];
}

export interface AdminPlanDTO extends PlanDTO {
  userCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface SubscriptionEventDTO {
  id: string;
  type: string;
  actorEmail: string | null;
  data: Record<string, unknown>;
  createdAt: string;
}

export interface AdminUserDTO {
  id: string;
  email: string;
  role: UserRole;
  plan: string;
  planName: string;
  status: SubscriptionStatus;
  storedStatus: SubscriptionStatus;
  trialEndsAt: string | null;
  currentPeriodEndsAt: string | null;
  daysLeft: number | null;
  requestedPlan: string | null;
  requestedMonths: number | null;
  planRequestedAt: string | null;
  tourCount: number;
  /** Images (scenes) across all of the user's tours. */
  sceneCount: number;
  /** Total size of those images as uploaded. */
  storageBytes: number;
  createdAt: string;
}

export interface AdminUserDetailDTO extends AdminUserDTO {
  events: SubscriptionEventDTO[];
}

export interface AdminUserListDTO {
  users: AdminUserDTO[];
  total: number;
  page: number;
  pageSize: number;
}

export interface AdminOverviewDTO {
  totalUsers: number;
  newLast7Days: number;
  byStatus: Record<SubscriptionStatus, number>;
  byPlan: { plan: string; name: string; count: number }[];
  /** Trials ending within the next 3 days. */
  trialsEndingSoon: number;
  pendingRequests: number;
  totalTours: number;
  totalScenes: number;
  totalStorageBytes: number;
}

export interface VariantDTO {
  width: number;
  url: string;
}

export interface HotspotDTO {
  id: string;
  sceneId: string;
  kind: HotspotKind;
  yaw: number;
  pitch: number;
  title: string;
  text: string;
  imageUrl: string | null;
  targetSceneId: string | null;
}

/** The subset of scene data the viewer needs. Shared by editor, public page and embed. */
export interface ViewerSceneDTO {
  id: string;
  name: string;
  width: number | null;
  height: number | null;
  northOffset: number;
  startView: View | null;
  /** Floor-plan pin (0..1 of the plan's width/height), or null when not placed. */
  mapX: number | null;
  mapY: number | null;
  placeholder: string | null;
  thumbUrl: string | null;
  variants: VariantDTO[];
  hotspots: HotspotDTO[];
}

export interface SceneDTO extends ViewerSceneDTO {
  tourId: string;
  position: number;
  status: SceneStatus;
  progress: number;
  error: string | null;
  sizeBytes: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface TourSummaryDTO {
  id: string;
  shareId: string;
  title: string;
  visibility: TourVisibility;
  sceneCount: number;
  viewCount: number;
  thumbnailUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface FloorPlanDTO {
  url: string;
  width: number;
  height: number;
}

export interface TourDTO extends TourSummaryDTO {
  description: string;
  startSceneId: string | null;
  startView: View | null;
  floorPlan: FloorPlanDTO | null;
  scenes: SceneDTO[];
}

export interface PublicTourDTO {
  shareId: string;
  title: string;
  description: string;
  visibility: TourVisibility;
  startSceneId: string | null;
  startView: View | null;
  floorPlan: FloorPlanDTO | null;
  scenes: ViewerSceneDTO[];
}

export interface PresignUploadResponse {
  scene: SceneDTO;
  upload: {
    url: string;
    fields: Record<string, string>;
    maxBytes: number;
    expiresAt: string;
  };
}

export interface LinkResultDTO {
  added: number;
  removed: number;
}

export interface FloorPlanPresignResponse {
  key: string;
  upload: PresignUploadResponse['upload'];
}

export interface TourStatsDTO {
  tourId: string;
  total: number;
  daily: { day: string; count: number }[];
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}
