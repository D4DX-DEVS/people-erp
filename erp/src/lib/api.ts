import type { DonatePage as DonatePageRecord, DonationCampaign, ManualContribution, ManualContributionInput, PublicDonatePage, PublicDonorsPage } from '@/types/donatePage';
import type {
  AdminSponsorCases, OfflineSponsorInput, PublicSponsorCases, SponsorCaseTable, Sponsorship, SponsorshipInput, SponsorshipResult, SponsorshipStatus, SponsorshipsPage,
} from '@/types/sponsorCase';

// API Base URL - must come from environment variable
// No fallback allowed for production safety
const API_BASE_URL = import.meta.env.VITE_API_URL;

if (!API_BASE_URL) {
  throw new Error(
    'VITE_API_URL environment variable is required. ' +
    'Please set it in your .env file or build configuration. ' +
    'No fallback values are allowed for security and configuration clarity.'
  );
}

// ── Franchise slug detection ─────────────────────────────────────────────────
/**
 * Derives the franchise slug from the current hostname.
 *
 * Rules (mirrors tenantResolver.js on the backend):
 *  1. VITE_FRANCHISE_SLUG env var — useful for local dev (e.g. VITE_FRANCHISE_SLUG=people)
 *  2. First subdomain segment when there are 3+ labels in the hostname
 *     e.g. "people.peopleerp.com" → "people"
 *  3. Falls back to undefined (no header sent) — backend will 404 for protected routes
 */
function getFranchiseSlug(): string | undefined {
  // For cross-franchise users: the active franchise slug is stored in localStorage
  // when a franchise is selected at login or switched via the header menu.
  const storedSlug = localStorage.getItem('activeFranchiseSlug');
  if (storedSlug) return storedSlug;

  // Hard override for local development / testing
  const envSlug = import.meta.env.VITE_FRANCHISE_SLUG as string | undefined;
  if (envSlug) return envSlug;

  const hostname = window.location.hostname;

  // Ignore pure localhost / IP addresses
  if (hostname === 'localhost' || /^\d{1,3}(\.\d{1,3}){3}$/.test(hostname)) {
    return undefined;
  }

  const parts = hostname.split('.');
  if (parts.length >= 3) {
    const sub = parts[0].toLowerCase();
    // Skip generic subdomains
    if (sub !== 'www' && sub !== 'api' && sub !== 'app') {
      return sub;
    }
  }

  return undefined;
}

// Types
export interface User {
  id: string;
  name: string;
  email?: string; // Made optional
  phone: string;
  role: string;
  /** True only for the platform-wide super admin — can manage all franchises */
  isSuperAdmin?: boolean;
  /** Franchise the user is currently authenticated against */
  franchiseId?: string | null;
  adminScope?: {
    level: string;
    regions: string[];
    state?: string;     // State reference (for state_admin)
    district?: string;  // District reference
    area?: string;      // Area reference (for area_admin and unit_admin)
    unit?: string;      // Unit reference (for unit_admin)
    projects: string[];
    schemes: string[];
  };
  profile?: any;
  isVerified: boolean;
  isActive: boolean;
  createdAt: string;
}

export interface Project {
  id: string;
  name: string;
  code: string;
  description: string;
  category: string;
  priority: string;
  scope: string;
  status: string;
  startDate: string;
  endDate: string;
  budget: {
    total: number;
    allocated: number;
    spent: number;
    currency: string;
  };
  progress: {
    percentage: number;
    milestones: Array<{
      name: string;
      description: string;
      targetDate: string;
      completedDate?: string;
      status: string;
    }>;
  };
  coordinator?: {
    id: string;
    name: string;
    email: string;
    role: string;
  } | null;
  targetRegions: Array<{
    id: string;
    name: string;
    type: string;
    code: string;
  }>;
  targetBeneficiaries: {
    estimated: number;
    actual: number;
  };
  budgetUtilization: number;
  remainingBudget: number;
  daysRemaining: number;
}

export interface Scheme {
  id: string;
  name: string;
  code: string;
  description: string;
  category: string;
  priority: string;
  status: string;
  project: {
    id: string;
    name: string;
    code: string;
    description: string;
  };
  targetRegions: Array<{
    id: string;
    name: string;
    type: string;
    code: string;
  }>;
  eligibility: {
    ageRange?: {
      min?: number;
      max?: number;
    };
    gender?: string;
    incomeLimit?: number;
    familySize?: {
      min?: number;
      max?: number;
    };
    educationLevel?: string;
    employmentStatus?: string;
    documents: Array<{
      type: string;
      required: boolean;
      description: string;
    }>;
  };
  budget: {
    total: number;
    allocated: number;
    spent: number;
    currency: string;
  };
  benefits: {
    type: string;
    amount?: number;
    frequency: string;
    duration?: number;
    description: string;
  };
  applicationSettings: {
    startDate: string;
    endDate: string;
    maxApplications: number;
    maxBeneficiaries?: number;
    autoApproval: boolean;
    requiresInterview: boolean;
    interviewSchedulerRoles?: string[];
    allowMultipleApplications: boolean;
  };
  renewalSettings?: {
    isRenewable: boolean;
    renewalPeriodDays?: number;
    maxRenewals?: number;
    autoNotifyBeforeDays?: number;
    requiresReapproval?: boolean;
    renewalFormConfigured?: boolean;
  };
  distributionTimeline: Array<{
    description: string;
    percentage: number;
    daysFromApproval: number;
    requiresVerification: boolean;
    notes?: string;
  }>;
  statusStages: Array<{
    name: string;
    description?: string;
    order: number;
    isRequired: boolean;
    allowedRoles: string[];
    autoTransition: boolean;
    transitionConditions?: string;
  }>;
  statistics: {
    totalApplications: number;
    approvedApplications: number;
    rejectedApplications: number;
    pendingApplications: number;
    totalBeneficiaries: number;
    totalAmountDisbursed: number;
  };
  budgetUtilization: number;
  remainingBudget: number;
  successRate: number;
  daysRemainingForApplication: number;
  createdBy: {
    id: string;
    name: string;
    email: string;
  };
  createdAt: string;
  updatedAt: string;
}

// Scheme Target Types
export interface SchemeTargetValueTarget {
  value: string;
  target: number;
}

export interface SchemeTargetCriteria {
  formFieldId: number;
  formFieldLabel: string;
  formFieldType: string;
  valueTargets: SchemeTargetValueTarget[];
}

export interface SchemeTargetMonthly {
  month: number;
  year: number;
  target: number;
  criteriaTargets: SchemeTargetCriteria[];
}

export interface SchemeTarget {
  _id?: string;
  scheme: string;
  totalTarget: number;
  description?: string;
  monthlyTargets: SchemeTargetMonthly[];
  monthlyTargetSum?: number;
  createdBy?: { name: string; email: string };
  updatedBy?: { name: string; email: string };
  createdAt?: string;
  updatedAt?: string;
}

export interface SchemeTargetFormField {
  id: number;
  label: string;
  type: string;
  options: { label: string; value: string }[];
  pageTitle: string;
}

export interface SchemeTargetValueProgress {
  value: string;
  target: number;
  achieved: number;
  percentage: number;
}

export interface SchemeTargetCriteriaProgress {
  formFieldId: number;
  formFieldLabel: string;
  formFieldType: string;
  valueProgress: SchemeTargetValueProgress[];
}

export interface SchemeTargetMonthlyProgress {
  month: number;
  year: number;
  target: number;
  achieved: number;
  percentage: number;
  criteriaProgress: SchemeTargetCriteriaProgress[];
}

export interface SchemeTargetProgress {
  scheme: string;
  totalTarget: number;
  totalAchieved: number;
  totalPercentage: number;
  monthlyProgress: SchemeTargetMonthlyProgress[];
}

export interface ApiResponse<T> {
  success: boolean;
  message: string;
  data?: T;
  timestamp: string;
}

export interface PaginatedResponse<T> {
  items: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    pages: number;
  };
}

// API Client Class
class ApiClient {
  private baseURL: string;
  private token: string | null = null;

  constructor(baseURL: string) {
    this.baseURL = baseURL;
    this.token = localStorage.getItem('token'); // Use 'token' to match useAuth hook
  }

  private getHeaders(): HeadersInit {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };

    // Always get the latest token from localStorage (don't rely on cached this.token)
    const currentToken = localStorage.getItem('token');
    if (currentToken) {
      this.token = currentToken; // Update cached token
      headers.Authorization = `Bearer ${currentToken}`;
    }

    // Multi-tenant: tell the backend which franchise this request belongs to
    const slug = getFranchiseSlug();
    if (slug) {
      headers['X-Franchise-Slug'] = slug;
    }

    return headers;
  }

  async request<T>(
    endpoint: string,
    options: RequestInit = {}
  ): Promise<ApiResponse<T>> {
    let url = `${this.baseURL}${endpoint}`;

    // Cross-franchise: forward the branch selected in the franchise tab bar so the
    // backend can scope reads to a single franchise (or "all"). The selection is
    // persisted by useCrossFranchise under this localStorage key. Harmless for
    // non-cross-franchise users — the backend ignores it unless isCrossFranchise.
    const franchiseFilter = localStorage.getItem('crossFranchiseFilter');
    if (franchiseFilter && !/[?&]franchiseFilter=/.test(url)) {
      url += `${url.includes('?') ? '&' : '?'}franchiseFilter=${encodeURIComponent(franchiseFilter)}`;
    }

    const method = (options.method || 'GET').toUpperCase();

    const headers = new Headers(this.getHeaders());
    if (options.headers) {
      const optionHeaders = new Headers(options.headers as HeadersInit);
      optionHeaders.forEach((value, key) => {
        headers.set(key, value);
      });
    }

    // If sending FormData, let the browser set the correct multipart boundary.
    // Keeping 'Content-Type: application/json' causes the backend to try JSON parsing and fail.
    if (options.body instanceof FormData) {
      headers.delete('Content-Type');
    }

    const config: RequestInit = {
      ...options,
      headers,
    };

    // Abort the request if the server takes too long, so the UI never hangs
    // indefinitely on "Submitting..." when the network/server is slow.
    const timeoutMs = (options as RequestInit & { timeoutMs?: number }).timeoutMs ?? 45000;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    if (!config.signal) {
      config.signal = controller.signal;
    }

    try {
      const response = await fetch(url, config);

      // Not every endpoint answers with JSON — the /export routes return raw
      // text/csv. Blindly calling response.json() on those throws a parse error
      // on the first comma, so pick the reader from the response content type.
      const contentType = response.headers.get('content-type') || '';
      const isJson = contentType.includes('json');
      const data: any = isJson ? await response.json() : await response.text();
      // Error branches below read .message/.errors — only valid on JSON bodies.
      const payload = data && typeof data === 'object' ? data : {};

      if (!response.ok) {
        // Handle authentication errors - but don't clear token automatically
        // Let the calling component decide what to do
        if (response.status === 401 || response.status === 403) {
          const error = new Error(payload.message || 'Authentication failed. Please login again.');
          (error as any).status = response.status;
          (error as any).isAuthError = true;
          throw error;
        }

        // Handle validation errors with detailed messages
        if (response.status === 400 && payload.errors && Array.isArray(payload.errors)) {
          const validationMessages = payload.errors.map((err: any) =>
            `${err.field}: ${err.message}`
          ).join(', ');
          const error = new Error(validationMessages || payload.message || 'Validation failed');
          (error as any).validationErrors = payload.errors;
          throw error;
        }

        const error = new Error(payload.message || `HTTP error! status: ${response.status}`);
        if (payload.code) (error as any).code = payload.code;
        if (payload.data) (error as any).data = payload.data;
        // Per-field messages ({ name: '...', field_3: '...' }), e.g. the event registration form
        if (payload.errors && typeof payload.errors === 'object') (error as any).errors = payload.errors;
        throw error;
      }

      return data;
    } catch (error) {
      // Surface a clear, user-friendly message when the request times out.
      if (error instanceof DOMException && error.name === 'AbortError') {
        const timeoutError = new Error(
          'The server is taking too long to respond. Please check your connection and try again.'
        );
        (timeoutError as any).isTimeout = true;
        console.error('API Request Timeout:', url);
        throw timeoutError;
      }
      console.error('API Request Error:', error);
      throw error;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  // Authentication Methods
  async requestOTP(phone: string, purpose: string = 'login'): Promise<ApiResponse<{
    expiresAt: string;
    attemptsRemaining: number;
    developmentOTP?: string;
  }>> {
    return this.request('/auth/send-otp', {
      method: 'POST',
      body: JSON.stringify({ phone, purpose }),
    });
  }

  async verifyOTP(phone: string, otp: string, purpose: string = 'login'): Promise<ApiResponse<{
    user: User;
    tokens: {
      accessToken: string;
      refreshToken: string;
      expiresIn: number;
    };
    loginMethod: string;
  }>> {
    const response = await this.request<{
      user: User;
      tokens: {
        accessToken: string;
        refreshToken: string;
        expiresIn: number;
      };
      loginMethod: string;
    }>('/auth/verify-otp', {
      method: 'POST',
      body: JSON.stringify({ phone, otp, purpose }),
    });

    if (response.success && response.data) {
      // Handle the nested tokens structure from backend
      const accessToken = response.data.tokens?.accessToken;
      if (accessToken) {
        this.token = accessToken;
        localStorage.setItem('token', this.token); // Use 'token' to match useAuth hook
        localStorage.setItem('user', JSON.stringify(response.data.user));
      }
    }

    return response;
  }

  async getProfile(): Promise<ApiResponse<{ user: User }>> {
    return this.request('/auth/me');
  }

  async getMyFranchises(): Promise<ApiResponse<{
    franchises: Array<{ id: string; slug: string; displayName: string; logoUrl?: string; role: string }>;
    isCrossFranchise: boolean;
    currentFranchiseId: string | null;
  }>> {
    return this.request('/auth/my-franchises');
  }

  async updateProfile(data: any): Promise<ApiResponse<{ user: User }>> {
    return this.request('/auth/profile', {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  }

  async changePassword(currentPassword: string | null, newPassword: string): Promise<ApiResponse<null>> {
    const body: any = { newPassword };
    if (currentPassword) body.currentPassword = currentPassword;
    return this.request('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify(body),
    });
  }

  async logout(): Promise<void> {
    try {
      await this.request('/auth/logout', { method: 'POST' });
    } catch (error) {
      console.error('Logout error:', error);
    } finally {
      this.token = null;
      // Clear admin tokens
      localStorage.removeItem('token'); // Use 'token' to match useAuth hook
      localStorage.removeItem('user');
      localStorage.removeItem('refreshToken');
      // Also clear any beneficiary data that might be lingering
      localStorage.removeItem('beneficiary_token');
      localStorage.removeItem('beneficiary_user');
      localStorage.removeItem('user_role');
    }
  }

  // Project Methods
  async getProjects(params?: {
    page?: number;
    limit?: number;
    status?: string;
    category?: string;
    priority?: string;
    search?: string;
    /** "order" lists projects in website order (the order set by drag-to-reorder) instead of newest first. */
    sort?: string;
  }): Promise<ApiResponse<{
    projects: Project[];
    pagination: {
      page: number;
      limit: number;
      total: number;
      pages: number;
    };
  }>> {
    const searchParams = new URLSearchParams();
    
    if (params) {
      Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null) {
          searchParams.append(key, value.toString());
        }
      });
    }

    const endpoint = `/projects${searchParams.toString() ? `?${searchParams.toString()}` : ''}`;
    return this.request(endpoint);
  }

  async getProject(id: string): Promise<ApiResponse<{ project: Project }>> {
    return this.request(`/projects/${id}`);
  }

  async createProject(projectData: Partial<Project>): Promise<ApiResponse<{ project: Project }>> {
    return this.request('/projects', {
      method: 'POST',
      body: JSON.stringify(projectData),
    });
  }

  async updateProject(id: string, projectData: Partial<Project>): Promise<ApiResponse<{ project: Project }>> {
    return this.request(`/projects/${id}`, {
      method: 'PUT',
      body: JSON.stringify(projectData),
    });
  }

  async deleteProject(id: string): Promise<ApiResponse<null>> {
    return this.request(`/projects/${id}`, {
      method: 'DELETE',
    });
  }

  async getProjectStats(): Promise<ApiResponse<{
    overview: {
      totalProjects: number;
      totalBudget: number;
      totalAllocated: number;
      totalSpent: number;
      activeProjects: number;
      completedProjects: number;
      totalBeneficiaries: number;
    };
    byCategory: Array<{
      _id: string;
      count: number;
      totalBudget: number;
      totalBeneficiaries: number;
    }>;
    byStatus: Array<{
      _id: string;
      count: number;
    }>;
  }>> {
    return this.request('/projects/stats');
  }

  // Scheme Methods
  async getSchemes(params?: {
    page?: number;
    limit?: number;
    status?: string;
    category?: string;
    project?: string;
    priority?: string;
    search?: string;
  }): Promise<ApiResponse<{
    schemes: Scheme[];
    pagination: {
      page: number;
      limit: number;
      total: number;
      pages: number;
    };
  }>> {
    const searchParams = new URLSearchParams();
    
    if (params) {
      Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null) {
          searchParams.append(key, value.toString());
        }
      });
    }

    const endpoint = `/schemes${searchParams.toString() ? `?${searchParams.toString()}` : ''}`;
    return this.request(endpoint);
  }

  async getScheme(id: string): Promise<ApiResponse<{ scheme: Scheme }>> {
    return this.request(`/schemes/${id}`);
  }

  async createScheme(schemeData: Partial<Scheme>): Promise<ApiResponse<{ scheme: Scheme }>> {
    return this.request('/schemes', {
      method: 'POST',
      body: JSON.stringify(schemeData),
    });
  }

  async updateScheme(id: string, schemeData: Partial<Scheme>): Promise<ApiResponse<{ scheme: Scheme }>> {
    return this.request(`/schemes/${id}`, {
      method: 'PUT',
      body: JSON.stringify(schemeData),
    });
  }

  async deleteScheme(id: string): Promise<ApiResponse<null>> {
    return this.request(`/schemes/${id}`, {
      method: 'DELETE',
    });
  }

  async getSchemeStats(): Promise<ApiResponse<{
    overview: {
      totalSchemes: number;
      totalBudget: number;
      totalAllocated: number;
      totalSpent: number;
      activeSchemes: number;
      totalApplications: number;
      totalBeneficiaries: number;
      totalAmountDisbursed: number;
    };
    byCategory: Array<{
      _id: string;
      count: number;
      totalBudget: number;
      totalBeneficiaries: number;
    }>;
    byStatus: Array<{
      _id: string;
      count: number;
    }>;
  }>> {
    return this.request('/schemes/stats');
  }

  async getActiveSchemes(): Promise<ApiResponse<{ schemes: Scheme[] }>> {
    return this.request('/schemes/active');
  }

  // Form Configuration Methods
  async getFormConfiguration(schemeId: string): Promise<ApiResponse<{ formConfiguration: any; hasConfiguration: boolean }>> {
    return this.request(`/schemes/${schemeId}/form-config`);
  }

  async updateFormConfiguration(schemeId: string, config: any): Promise<ApiResponse<{ formConfiguration: any }>> {
    return this.request(`/schemes/${schemeId}/form-config`, {
      method: 'PUT',
      body: JSON.stringify(config),
    });
  }

  // User Methods
  async getUsers(params?: {
    page?: number;
    limit?: number;
    role?: string;
    search?: string;
  }): Promise<ApiResponse<{
    users: User[];
    pagination: {
      page: number;
      limit: number;
      total: number;
      pages: number;
    };
  }>> {
    const searchParams = new URLSearchParams();
    
    if (params) {
      Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null) {
          searchParams.append(key, value.toString());
        }
      });
    }

    const endpoint = `/users${searchParams.toString() ? `?${searchParams.toString()}` : ''}`;
    return this.request(endpoint);
  }

  // Utility Methods
  isAuthenticated(): boolean {
    // Always check localStorage for the latest token
    const currentToken = this.token || localStorage.getItem('token'); // Use 'token' to match useAuth hook
    return !!currentToken;
  }

  getCurrentUser(): User | null {
    const userStr = localStorage.getItem('user');
    return userStr ? JSON.parse(userStr) : null;
  }

  setToken(token: string): void {
    this.token = token;
    localStorage.setItem('token', token); // Use 'token' to match useAuth hook
  }

  // Enhanced User Methods
  async getUserStats(): Promise<ApiResponse<{
    overview: {
      totalUsers: number;
      activeUsers: number;
      verifiedUsers: number;
    };
    byRole: Array<{
      _id: string;
      count: number;
      active: number;
    }>;
    byRegion: Array<{
      _id: {
        regionId: string;
        regionName: string;
        regionType: string;
      };
      userCount: number;
    }>;
  }>> {
    return this.request('/users/statistics');
  }

  async getUsersByRole(role: string): Promise<ApiResponse<{ users: User[] }>> {
    return this.request(`/users/role/${role}`);
  }

  async getUserById(id: string): Promise<ApiResponse<{ user: User }>> {
    return this.request(`/users/${id}`);
  }

  async createUser(userData: Partial<User>): Promise<ApiResponse<{ user: User }>> {
    return this.request('/users', {
      method: 'POST',
      body: JSON.stringify(userData),
    });
  }

  async updateUser(id: string, userData: Partial<User>): Promise<ApiResponse<{ user: User }>> {
    return this.request(`/users/${id}`, {
      method: 'PUT',
      body: JSON.stringify(userData),
    });
  }

  async deleteUser(id: string): Promise<ApiResponse<null>> {
    return this.request(`/users/${id}`, {
      method: 'DELETE',
    });
  }

  async toggleUserStatus(id: string, isActive: boolean): Promise<ApiResponse<{ user: User }>> {
    return this.request(`/users/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive }),
    });
  }

  async resetUserPassword(id: string, newPassword: string): Promise<ApiResponse<null>> {
    return this.request(`/users/${id}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ newPassword }),
    });
  }

  async assignRole(id: string, role: string, adminScope?: any): Promise<ApiResponse<{ user: User }>> {
    return this.request(`/users/${id}/role`, {
      method: 'PUT',
      body: JSON.stringify({ role, adminScope }),
    });
  }

  async getUserRoles(id: string): Promise<ApiResponse<{ roles: any[] }>> {
    return this.request(`/users/${id}/roles`);
  }

  async getUserFranchiseMemberships(id: string): Promise<ApiResponse<{ franchises: any[] }>> {
    return this.request(`/users/${id}/franchise-memberships`);
  }

  async addUserRole(id: string, role: string, adminScope?: any, franchiseIds?: string[]): Promise<ApiResponse<{ results: any[] }>> {
    return this.request(`/users/${id}/roles`, {
      method: 'POST',
      body: JSON.stringify({ role, adminScope, franchiseIds }),
    });
  }

  async removeUserRole(id: string, role: string): Promise<ApiResponse<{}>> {
    return this.request(`/users/${id}/roles/${role}`, {
      method: 'DELETE',
    });
  }
}

// Export singleton instance
export const apiClient = new ApiClient(API_BASE_URL);

// Helper to build export URL with query params
function buildExportUrl(basePath: string, params?: Record<string, unknown>): string {
  const searchParams = new URLSearchParams();
  if (params) {
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') {
        searchParams.append(key, String(value));
      }
    });
  }
  const qs = searchParams.toString();
  return `${basePath}${qs ? `?${qs}` : ''}`;
}

// Export convenience methods
export const auth = {
  requestOTP: (phone: string, purpose?: string) => apiClient.requestOTP(phone, purpose),
  verifyOTP: (phone: string, otp: string, purpose?: string) => apiClient.verifyOTP(phone, otp, purpose),
  getProfile: () => apiClient.getProfile(),
  getMyFranchises: () => apiClient.getMyFranchises(),
  updateProfile: (data: any) => apiClient.updateProfile(data),
  changePassword: (currentPassword: string | null, newPassword: string) => apiClient.changePassword(currentPassword, newPassword),
  logout: () => apiClient.logout(),
  isAuthenticated: () => apiClient.isAuthenticated(),
  getCurrentUser: () => apiClient.getCurrentUser(),
};

export const projects = {
  getAll: (params?: any) => apiClient.getProjects(params),
  getById: (id: string) => apiClient.getProject(id),
  create: (data: Partial<Project>) => apiClient.createProject(data),
  update: (id: string, data: Partial<Project>) => apiClient.updateProject(id, data),
  delete: (id: string) => apiClient.deleteProject(id),
  getStats: () => apiClient.getProjectStats(),
  export: (params?: any) => extendedApiClient.request(buildExportUrl('/projects/export', params)),
};

export const schemes = {
  getAll: (params?: any) => apiClient.getSchemes(params),
  getById: (id: string) => apiClient.getScheme(id),
  create: (data: Partial<Scheme>) => apiClient.createScheme(data),
  update: (id: string, data: Partial<Scheme>) => apiClient.updateScheme(id, data),
  delete: (id: string) => apiClient.deleteScheme(id),
  getStats: () => apiClient.getSchemeStats(),
  getActive: () => apiClient.getActiveSchemes(),
  getFormConfig: (id: string) => apiClient.getFormConfiguration(id),
  updateFormConfig: (id: string, config: any) => apiClient.updateFormConfiguration(id, config),
  publishForm: (id: string, data: { isPublished: boolean }) => apiClient.request(`/schemes/${id}/form-config/publish`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  }),
  // Renewal form config
  getRenewalFormConfig: (schemeId: string) => extendedApiClient.request(`/form-configurations/schemes/${schemeId}/renewal-form-config`),
  updateRenewalFormConfig: (schemeId: string, config: any) => extendedApiClient.request(`/form-configurations/schemes/${schemeId}/renewal-form-config`, {
    method: 'PUT',
    body: JSON.stringify(config),
  }),
  deleteRenewalFormConfig: (schemeId: string) => extendedApiClient.request(`/form-configurations/schemes/${schemeId}/renewal-form-config`, {
    method: 'DELETE',
  }),
  export: (params?: any) => extendedApiClient.request(buildExportUrl('/schemes/export', params)),
  // Scheme Targets
  getTargets: (schemeId: string) => extendedApiClient.request(`/scheme-targets/${schemeId}`),
  upsertTargets: (schemeId: string, data: any) => extendedApiClient.request(`/scheme-targets/${schemeId}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  }),
  deleteTargets: (schemeId: string) => extendedApiClient.request(`/scheme-targets/${schemeId}`, {
    method: 'DELETE',
  }),
  getTargetProgress: (schemeId: string) => extendedApiClient.request(`/scheme-targets/${schemeId}/progress`),
  getTargetFormFields: (schemeId: string) => extendedApiClient.request(`/scheme-targets/${schemeId}/form-fields`),
};

export const users = {
  getAll: (params?: any) => apiClient.getUsers(params),
  getById: (id: string) => apiClient.getUserById(id),
  getStats: () => apiClient.getUserStats(),
  getByRole: (role: string) => apiClient.getUsersByRole(role),
  create: (data: Partial<User>) => apiClient.createUser(data),
  update: (id: string, data: Partial<User>) => apiClient.updateUser(id, data),
  delete: (id: string) => apiClient.deleteUser(id),
  toggleStatus: (id: string, isActive: boolean) => apiClient.toggleUserStatus(id, isActive),
  resetPassword: (id: string, newPassword: string) => apiClient.resetUserPassword(id, newPassword),
  assignRole: (id: string, role: string, adminScope?: any) => apiClient.assignRole(id, role, adminScope),
  getRoles: (id: string) => apiClient.getUserRoles(id),
  getFranchiseMemberships: (id: string) => apiClient.getUserFranchiseMemberships(id),
  addRole: (id: string, role: string, adminScope?: any, franchiseIds?: string[]) => apiClient.addUserRole(id, role, adminScope, franchiseIds),
  removeRole: (id: string, role: string) => apiClient.removeUserRole(id, role),
  export: (params?: any) => extendedApiClient.request(buildExportUrl('/users/export', params)),
};

// Location Types
export interface Location {
  id: string;
  name: string;
  type: 'state' | 'district' | 'area' | 'unit';
  code: string;
  parent?: {
    id: string;
    name: string;
    type: string;
    code: string;
  };
  coordinates?: {
    latitude: number;
    longitude: number;
  };
  population?: number;
  area?: number;
  contactPerson?: {
    name: string;
    phone: string;
    email: string;
  };
  isActive: boolean;
  description?: string;
  establishedDate?: string;
  childrenCount?: number;
  fullPath?: string;
  createdBy?: {
    id: string;
    name: string;
  };
  createdAt: string;
  updatedAt: string;
}

// Add location methods to ApiClient class
class ExtendedApiClient extends ApiClient {
  // Location Methods
  async getLocations(params?: {
    page?: number;
    limit?: number;
    type?: string;
    parent?: string;
    search?: string;
    isActive?: boolean;
  }): Promise<ApiResponse<{
    locations: Location[];
    pagination: {
      page: number;
      limit: number;
      total: number;
      pages: number;
    };
  }>> {
    const searchParams = new URLSearchParams();
    
    if (params) {
      Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null) {
          searchParams.append(key, value.toString());
        }
      });
    }

    const endpoint = `/locations${searchParams.toString() ? `?${searchParams.toString()}` : ''}`;
    return this.request(endpoint);
  }

  async getLocationHierarchy(parentId?: string): Promise<ApiResponse<{
    hierarchy: Location[];
  }>> {
    const endpoint = `/locations/hierarchy${parentId ? `?parentId=${parentId}` : ''}`;
    return this.request(endpoint);
  }

  async getLocation(id: string): Promise<ApiResponse<{ location: Location }>> {
    return this.request(`/locations/${id}`);
  }

  async createLocation(locationData: Partial<Location>): Promise<ApiResponse<{ location: Location }>> {
    return this.request('/locations', {
      method: 'POST',
      body: JSON.stringify(locationData),
    });
  }

  async updateLocation(id: string, locationData: Partial<Location>): Promise<ApiResponse<{ location: Location }>> {
    return this.request(`/locations/${id}`, {
      method: 'PUT',
      body: JSON.stringify(locationData),
    });
  }

  async deleteLocation(id: string): Promise<ApiResponse<null>> {
    return this.request(`/locations/${id}`, {
      method: 'DELETE',
    });
  }

  async getLocationStats(): Promise<ApiResponse<{
    overview: {
      total: number;
      recentlyAdded: number;
    };
    byType: Array<{
      _id: string;
      count: number;
      active: number;
    }>;
  }>> {
    return this.request('/locations/statistics');
  }

  async getLocationsByType(type: string, params?: {
    parent?: string;
    active?: boolean;
  }): Promise<ApiResponse<{ locations: Location[] }>> {
    const searchParams = new URLSearchParams();
    
    if (params) {
      Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null) {
          searchParams.append(key, value.toString());
        }
      });
    }

    const endpoint = `/locations/by-type/${type}${searchParams.toString() ? `?${searchParams.toString()}` : ''}`;
    return this.request(endpoint);
  }

  // Beneficiary Methods
  async getBeneficiaries(params?: {
    page?: number;
    limit?: number;
    search?: string;
    status?: string;
    state?: string;
    district?: string;
    area?: string;
    unit?: string;
  }): Promise<ApiResponse<{
    beneficiaries: any[];
    pagination: {
      current: number;
      pages: number;
      total: number;
      limit: number;
    };
  }>> {
    const searchParams = new URLSearchParams();
    
    if (params) {
      Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null) {
          searchParams.append(key, value.toString());
        }
      });
    }

    const endpoint = `/beneficiaries${searchParams.toString() ? `?${searchParams.toString()}` : ''}`;
    return this.request(endpoint);
  }

  async getBeneficiary(id: string): Promise<ApiResponse<any>> {
    return this.request(`/beneficiaries/${id}`);
  }

  async createBeneficiary(beneficiaryData: any): Promise<ApiResponse<any>> {
    return this.request('/beneficiaries', {
      method: 'POST',
      body: JSON.stringify(beneficiaryData),
    });
  }

  async updateBeneficiary(id: string, beneficiaryData: any): Promise<ApiResponse<any>> {
    return this.request(`/beneficiaries/${id}`, {
      method: 'PUT',
      body: JSON.stringify(beneficiaryData),
    });
  }

  async deleteBeneficiary(id: string): Promise<ApiResponse<null>> {
    return this.request(`/beneficiaries/${id}`, {
      method: 'DELETE',
    });
  }

  async verifyBeneficiary(id: string): Promise<ApiResponse<any>> {
    return this.request(`/beneficiaries/${id}/verify`, {
      method: 'PATCH',
    });
  }

  // Application Methods
  async getApplications(params?: {
    page?: number;
    limit?: number;
    search?: string;
    status?: string;
    scheme?: string;
    project?: string;
    state?: string;
    district?: string;
    area?: string;
    unit?: string;
    formFilters?: string;
  }): Promise<ApiResponse<{
    applications: any[];
    pagination: {
      current: number;
      pages: number;
      total: number;
      limit: number;
    };
  }>> {
    const searchParams = new URLSearchParams();
    
    if (params) {
      Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null) {
          searchParams.append(key, value.toString());
        }
      });
    }

    const endpoint = `/applications${searchParams.toString() ? `?${searchParams.toString()}` : ''}`;
    return this.request(endpoint);
  }

  async getApplication(id: string): Promise<ApiResponse<any>> {
    return this.request(`/applications/${id}`);
  }

  async createApplication(applicationData: any): Promise<ApiResponse<any>> {
    return this.request('/applications', {
      method: 'POST',
      body: JSON.stringify(applicationData),
    });
  }

  async updateApplication(id: string, applicationData: any): Promise<ApiResponse<any>> {
    return this.request(`/applications/${id}`, {
      method: 'PUT',
      body: JSON.stringify(applicationData),
    });
  }

  async reviewApplication(id: string, reviewData: any): Promise<ApiResponse<any>> {
    return this.request(`/applications/${id}/review`, {
      method: 'PATCH',
      body: JSON.stringify(reviewData),
    });
  }

  async approveApplication(id: string, approvalData: any): Promise<ApiResponse<any>> {
    return this.request(`/applications/${id}/approve`, {
      method: 'PUT',
      body: JSON.stringify(approvalData),
    });
  }

  async deleteApplication(id: string): Promise<ApiResponse<null>> {
    return this.request(`/applications/${id}`, {
      method: 'DELETE',
    });
  }
}

// Create extended API client instance
const extendedApiClient = new ExtendedApiClient(API_BASE_URL);

export const locations = {
  getAll: (params?: any) => extendedApiClient.getLocations(params),
  getHierarchy: (parentId?: string) => extendedApiClient.getLocationHierarchy(parentId),
  getById: (id: string) => extendedApiClient.getLocation(id),
  create: (data: Partial<Location>) => extendedApiClient.createLocation(data),
  update: (id: string, data: Partial<Location>) => extendedApiClient.updateLocation(id, data),
  delete: (id: string) => extendedApiClient.deleteLocation(id),
  getStats: () => extendedApiClient.getLocationStats(),
  getByType: (type: string, params?: any) => extendedApiClient.getLocationsByType(type, params),
  export: (params?: any) => extendedApiClient.request(buildExportUrl('/locations/export', params)),
};

export const beneficiaries = {
  getAll: (params?: any) => extendedApiClient.getBeneficiaries(params),
  getById: (id: string) => extendedApiClient.getBeneficiary(id),
  create: (data: any) => extendedApiClient.createBeneficiary(data),
  update: (id: string, data: any) => extendedApiClient.updateBeneficiary(id, data),
  delete: (id: string) => extendedApiClient.deleteBeneficiary(id),
  verify: (id: string) => extendedApiClient.verifyBeneficiary(id),
  export: (params?: any) => extendedApiClient.request(buildExportUrl('/beneficiaries/export', params)),
};

// Form-builder dropdown field exposed as an application-list filter
export interface ApplicationFilterField {
  id: number;
  key: string;
  label: string;
  options: string[];
}

// Answerable question of a scheme's form, usable in advanced question filters.
// `kind` decides the operators: choice/multi (option lists), boolean
// (checkbox), number, date, text. Keep in sync with api/src/utils/formDataFilter.js
export type QuestionKind = 'choice' | 'multi' | 'boolean' | 'number' | 'date' | 'text';

export interface ApplicationQuestionField {
  id: number;
  key: string;
  label: string;
  type: string;
  kind: QuestionKind;
  options: string[];
  page: string;
}

// Column the admin can pick for the applications Excel export
export interface ExportFieldOption {
  key: string;
  label: string;
  default: boolean;
}

export interface ExportFieldGroup {
  id: string;
  label: string;
  fields: ExportFieldOption[];
}

// One advanced question filter condition, sent as JSON in `formRules`
export interface FormRule {
  key: string;
  op: string;
  values?: string[];
  value?: string;
  value2?: string;
}

export interface FormRules {
  match: 'all' | 'any';
  rules: FormRule[];
}

export const applications = {
  getAll: (params?: any) => extendedApiClient.getApplications(params),
  getById: (id: string) => extendedApiClient.getApplication(id),
  create: (data: any) => extendedApiClient.createApplication(data),
  update: (id: string, data: any) => extendedApiClient.updateApplication(id, data),
  review: (id: string, data: any) => extendedApiClient.reviewApplication(id, data),
  approve: (id: string, data: any) => extendedApiClient.approveApplication(id, data),
  delete: (id: string) => extendedApiClient.deleteApplication(id),
  updateStage: (id: string, stageId: string, data: { status: string; notes?: string }) => 
    extendedApiClient.request(`/applications/${id}/stages/${stageId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  getPendingCommitteeApprovals: (params?: any) => {
    const searchParams = new URLSearchParams();
    if (params) {
      Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null) {
          searchParams.append(key, value.toString());
        }
      });
    }
    return extendedApiClient.request(`/applications/committee/pending${searchParams.toString() ? `?${searchParams.toString()}` : ''}`);
  },
  committeeDecision: (id: string, data: { decision: 'approved' | 'rejected'; comments?: string; distributionTimeline?: any[] }) => 
    extendedApiClient.request(`/applications/${id}/committee-decision`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  getAvailableRevertRoles: (id: string) =>
    extendedApiClient.request(`/applications/${id}/available-revert-roles`, {
      method: 'GET',
    }),
  revert: (id: string, data: { targetRole: string; reason: string }) =>
    extendedApiClient.request(`/applications/${id}/revert`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  getUndoInfo: (id: string) =>
    extendedApiClient.request(`/applications/${id}/undo`, { method: 'GET' }),
  undo: (id: string, data: { reason: string; mode: 'revert' | 'reject' }) =>
    extendedApiClient.request(`/applications/${id}/undo`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  hold: (id: string, data: { reason: string }) =>
    extendedApiClient.request(`/applications/${id}/hold`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  releaseHold: (id: string, data: { notes?: string }) =>
    extendedApiClient.request(`/applications/${id}/release-hold`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  addStageComment: (id: string, stageId: string, data: { comment: string; role?: string }) =>
    extendedApiClient.request(`/applications/${id}/stages/${stageId}/comment`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  uploadStageDocument: async (id: string, stageId: string, docIndex: number, file: File) => {
    const formData = new FormData();
    formData.append('document', file);
    const token = localStorage.getItem('token');
    const baseUrl = import.meta.env.VITE_API_URL || '/api/v1';
    const response = await fetch(`${baseUrl}/applications/${id}/stages/${stageId}/documents/${docIndex}`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`,
      },
      body: formData,
    });
    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.message || 'Failed to upload document');
    }
    return response.json();
  },
  // Optional supporting file on a verification stage
  uploadStageAttachment: async (id: string, stageId: string, file: File, note?: string) => {
    const formData = new FormData();
    formData.append('document', file);
    if (note) formData.append('note', note);
    const token = localStorage.getItem('token');
    const baseUrl = import.meta.env.VITE_API_URL || '/api/v1';
    const headers: Record<string, string> = { 'Authorization': `Bearer ${token}` };
    const slug = getFranchiseSlug();
    if (slug) headers['X-Franchise-Slug'] = slug;
    const response = await fetch(`${baseUrl}/applications/${id}/stages/${stageId}/attachments`, {
      method: 'POST',
      headers,
      body: formData,
    });
    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      throw new Error(errorData.message || 'Failed to upload attachment');
    }
    return response.json();
  },
  deleteStageAttachment: (id: string, stageId: string, attachmentId: string) =>
    extendedApiClient.request(`/applications/${id}/stages/${stageId}/attachments/${attachmentId}`, {
      method: 'DELETE',
    }),
  // Admin-side replacement of a form file field (returns the stored file's public URL)
  uploadFormFile: async (file: File, folder: string): Promise<{ url: string; originalName?: string; mimetype?: string; size?: number }> => {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('folder', folder);
    const token = localStorage.getItem('token');
    const baseUrl = import.meta.env.VITE_API_URL || '/api/v1';
    const headers: Record<string, string> = { 'Authorization': `Bearer ${token}` };
    const slug = getFranchiseSlug();
    if (slug) headers['X-Franchise-Slug'] = slug;
    const response = await fetch(`${baseUrl}/upload/single`, {
      method: 'POST',
      headers,
      body: formData,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || !data.success || !data.data?.file?.url) {
      throw new Error(data.message || 'File upload failed');
    }
    return data.data.file;
  },
  syncStatus: (id: string) =>
    extendedApiClient.request(`/applications/${id}/sync-status`, {
      method: 'POST',
    }),
  // Renewal endpoints
  getRenewalDue: (params?: any) => {
    const searchParams = new URLSearchParams();
    if (params) {
      Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== '') {
          searchParams.append(key, (value as string).toString());
        }
      });
    }
    return extendedApiClient.request(`/applications/renewal-due${searchParams.toString() ? `?${searchParams.toString()}` : ''}`);
  },
  getRenewalHistory: (id: string) => extendedApiClient.request(`/applications/${id}/renewal-history`),
  modifyApproved: (id: string, data: { approvedAmount?: number; comments?: string; reason: string; distributionTimeline?: any[] }) =>
    extendedApiClient.request(`/applications/${id}/modify-approved`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  getDuplicates: (id: string) =>
    extendedApiClient.request(`/applications/${id}/duplicates`),
  updateLocation: (id: string, data: { district?: string; area: string; unit: string; reason?: string }) =>
    extendedApiClient.request(`/applications/${id}/location`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  getReceipts: (params?: any) => {
    const searchParams = new URLSearchParams();
    if (params) {
      Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== '') {
          searchParams.append(key, (value as string).toString());
        }
      });
    }
    return extendedApiClient.request(`/applications/receipts${searchParams.toString() ? `?${searchParams.toString()}` : ''}`);
  },
  getDistributions: (params?: { status?: string; search?: string; page?: number; limit?: number }) => {
    const searchParams = new URLSearchParams();
    if (params) {
      Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== '') {
          searchParams.append(key, (value as string).toString());
        }
      });
    }
    return extendedApiClient.request(`/applications/distributions${searchParams.toString() ? `?${searchParams.toString()}` : ''}`);
  },
  markDistributed: (
    applicationId: string,
    data: { paymentId?: string | null; distributedAt: string; method: string; referenceNumber?: string; notes?: string }
  ) =>
    extendedApiClient.request(`/applications/${applicationId}/distribute`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  export: (params?: any) => extendedApiClient.request(buildExportUrl('/applications/export', params)),
  getFilterFields: (scheme: string) =>
    extendedApiClient.request<{ fields: ApplicationFilterField[]; questions?: ApplicationQuestionField[] }>(`/applications/filter-fields?scheme=${encodeURIComponent(scheme)}`),
  /** Columns for the Excel export; with a scheme also its form answers (answerGroups). */
  getExportFields: (scheme?: string) =>
    extendedApiClient.request<{ groups: ExportFieldGroup[]; answerGroups: ExportFieldGroup[] }>(
      `/applications/export-fields${scheme ? `?scheme=${encodeURIComponent(scheme)}` : ''}`
    ),
  /** Excel file of the applications matching `params`, with only the `fields` columns. */
  exportExcel: async (params: Record<string, unknown>, fields: string[]): Promise<Blob> => {
    const baseUrl = import.meta.env.VITE_API_URL || '/api/v1';
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') query.set(key, String(value));
    });
    query.set('format', 'xlsx');
    query.set('fields', fields.join(','));
    const franchiseFilter = localStorage.getItem('crossFranchiseFilter');
    if (franchiseFilter) query.set('franchiseFilter', franchiseFilter);
    const headers: Record<string, string> = { Authorization: `Bearer ${localStorage.getItem('token')}` };
    const slug = getFranchiseSlug();
    if (slug) headers['X-Franchise-Slug'] = slug;
    const response = await fetch(`${baseUrl}/applications/export?${query.toString()}`, { headers });
    const type = response.headers.get('content-type') || '';
    if (!response.ok || !type.includes('spreadsheetml')) {
      let message = 'Could not export applications';
      if (type.includes('json')) message = (await response.json().catch(() => null))?.message || message;
      throw new Error(message);
    }
    return response.blob();
  },
  downloadPdf: async (id: string): Promise<Blob> => {
    const baseUrl = import.meta.env.VITE_API_URL || '/api/v1';
    const token = localStorage.getItem('token');
    // Same franchise context as every other API call, so the download is
    // scoped (and access-checked) against the franchise the user is viewing.
    const headers: Record<string, string> = { 'Authorization': `Bearer ${token}` };
    const slug = getFranchiseSlug();
    if (slug) headers['X-Franchise-Slug'] = slug;
    const franchiseFilter = localStorage.getItem('crossFranchiseFilter');
    const query = franchiseFilter ? `?franchiseFilter=${encodeURIComponent(franchiseFilter)}` : '';
    const response = await fetch(`${baseUrl}/applications/${id}/pdf${query}`, {
      method: 'GET',
      headers,
    });
    if (!response.ok) throw new Error('Failed to download application PDF');
    // Never save a non-PDF response (e.g. an HTML page) under a .pdf name.
    if (!(response.headers.get('content-type') || '').includes('application/pdf')) {
      throw new Error('Server did not return a PDF');
    }
    return response.blob();
  },
};

export const budget = {
  getOverview: (period?: string) => {
    const params = new URLSearchParams();
    if (period) params.append('period', period);
    return extendedApiClient.request(`/budget/overview${params.toString() ? `?${params.toString()}` : ''}`);
  },
  getProjects: (period?: string) => {
    const params = new URLSearchParams();
    if (period) params.append('period', period);
    return extendedApiClient.request(`/budget/projects${params.toString() ? `?${params.toString()}` : ''}`);
  },
  getSchemes: (period?: string) => {
    const params = new URLSearchParams();
    if (period) params.append('period', period);
    return extendedApiClient.request(`/budget/schemes${params.toString() ? `?${params.toString()}` : ''}`);
  },
  getTransactions: (limit?: number, filters?: any) => {
    const params = new URLSearchParams();
    if (limit) params.append('limit', limit.toString());
    if (filters) {
      Object.entries(filters).forEach(([key, value]) => {
        if (value) params.append(key, value.toString());
      });
    }
    return extendedApiClient.request(`/budget/transactions${params.toString() ? `?${params.toString()}` : ''}`);
  },
  getMonthlySummary: (year?: number, months?: number, period?: string) => {
    const params = new URLSearchParams();
    if (year) params.append('year', year.toString());
    if (months) params.append('months', months.toString());
    if (period) params.append('period', period);
    return extendedApiClient.request(`/budget/monthly-summary${params.toString() ? `?${params.toString()}` : ''}`);
  },
  getByCategory: (period?: string) => {
    const params = new URLSearchParams();
    if (period) params.append('period', period);
    return extendedApiClient.request(`/budget/by-category${params.toString() ? `?${params.toString()}` : ''}`);
  },
  getAnalytics: (period?: string) => {
    const params = new URLSearchParams();
    if (period) params.append('period', period);
    return extendedApiClient.request(`/budget/analytics${params.toString() ? `?${params.toString()}` : ''}`);
  },
};

export const donors = {
  getAll: (params?: any) => {
    const searchParams = new URLSearchParams();
    if (params) {
      Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== '') {
          searchParams.append(key, value.toString());
        }
      });
    }
    const queryString = searchParams.toString();
    const url = `/donors${queryString ? `?${queryString}` : ''}`;
    return extendedApiClient.request(url);
  },
  getById: (id: string) => extendedApiClient.request(`/donors/${id}`),
  create: (data: any) => extendedApiClient.request('/donors', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: any) => extendedApiClient.request(`/donors/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete: (id: string) => extendedApiClient.request(`/donors/${id}`, { method: 'DELETE' }),
  updateStatus: (id: string, status: string) => extendedApiClient.request(`/donors/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  verify: (id: string, data: any) => extendedApiClient.request(`/donors/${id}/verify`, { method: 'PATCH', body: JSON.stringify(data) }),
  getStats: () => extendedApiClient.request('/donors/analytics/stats'),
  getTop: (limit?: number) => extendedApiClient.request(`/donors/analytics/top${limit ? `?limit=${limit}` : ''}`),
  getTrends: (months?: number) => extendedApiClient.request(`/donors/analytics/trends${months ? `?months=${months}` : ''}`),
  getDonations: (params?: any) => {
    const searchParams = new URLSearchParams();
    if (params) {
      Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== '') {
          searchParams.append(key, value.toString());
        }
      });
    }
    const queryString = searchParams.toString();
    return extendedApiClient.request(`/donors/donations${queryString ? `?${queryString}` : ''}`);
  },
  getDonationHistory: (params?: any) => {
    const searchParams = new URLSearchParams();
    if (params) {
      Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== '') {
          searchParams.append(key, value.toString());
        }
      });
    }
    const queryString = searchParams.toString();
    return extendedApiClient.request(`/donors/history${queryString ? `?${queryString}` : ''}`);
  },
  search: (query: string, limit?: number) => extendedApiClient.request(`/donors/search?q=${encodeURIComponent(query)}${limit ? `&limit=${limit}` : ''}`),
  getSuggestions: (programId?: string) => extendedApiClient.request(`/donors/suggestions${programId ? `?programId=${programId}` : ''}`),
  bulkUpdateStatus: (donorIds: string[], status: string) => extendedApiClient.request('/donors/bulk/status', { method: 'PATCH', body: JSON.stringify({ donorIds, status }) }),
  bulkAssignTags: (donorIds: string[], tags: string[]) => extendedApiClient.request('/donors/bulk/tags', { method: 'PATCH', body: JSON.stringify({ donorIds, tags }) }),
  sendCommunication: (data: any) => extendedApiClient.request('/donors/communicate', { method: 'POST', body: JSON.stringify(data) }),
  export: (params?: any) => extendedApiClient.request(buildExportUrl('/donors/export', params)),
};

export const donations = {
  getAll: (params?: any) => {
    const searchParams = new URLSearchParams();
    if (params) {
      Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== '') {
          searchParams.append(key, value.toString());
        }
      });
    }
    const queryString = searchParams.toString();
    const url = `/donations${queryString ? `?${queryString}` : ''}`;
    return extendedApiClient.request(url);
  },
  getById: (id: string) => extendedApiClient.request(`/donations/${id}`),
  create: (data: any) => extendedApiClient.request('/donations', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: any) => extendedApiClient.request(`/donations/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete: (id: string) => extendedApiClient.request(`/donations/${id}`, { method: 'DELETE' }),
  updateStatus: (id: string, status: string) => extendedApiClient.request(`/donations/${id}/status`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  getStats: () => extendedApiClient.request('/donations/analytics/stats'),
  getRecent: (limit?: number) => extendedApiClient.request(`/donations/analytics/recent${limit ? `?limit=${limit}` : ''}`),
  getTrends: (months?: number) => extendedApiClient.request(`/donations/analytics/trends${months ? `?months=${months}` : ''}`),
  getHistory: (params?: any) => {
    const searchParams = new URLSearchParams();
    if (params) {
      Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== '') {
          searchParams.append(key, value.toString());
        }
      });
    }
    const queryString = searchParams.toString();
    return extendedApiClient.request(`/donors/history${queryString ? `?${queryString}` : ''}`);
  },
  getByDonor: (donorId: string, params?: any) => {
    const searchParams = new URLSearchParams();
    if (params) {
      Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== '') {
          searchParams.append(key, value.toString());
        }
      });
    }
    const queryString = searchParams.toString();
    return extendedApiClient.request(`/donations/donor/${donorId}${queryString ? `?${queryString}` : ''}`);
  },
  export: (params?: any) => extendedApiClient.request(buildExportUrl('/donations/export', params)),
  /** PDF receipt of a completed donation (admin re-issue / print). */
  getReceiptPdf: async (id: string): Promise<Blob> => {
    const baseUrl = import.meta.env.VITE_API_URL || '/api/v1';
    const token = localStorage.getItem('token');
    const headers: Record<string, string> = { 'Authorization': `Bearer ${token}` };
    const slug = getFranchiseSlug();
    if (slug) headers['X-Franchise-Slug'] = slug;
    const franchiseFilter = localStorage.getItem('crossFranchiseFilter');
    const query = franchiseFilter ? `?franchiseFilter=${encodeURIComponent(franchiseFilter)}` : '';
    const response = await fetch(`${baseUrl}/donations/${id}/receipt${query}`, { method: 'GET', headers });
    if (!response.ok) {
      let message = 'Failed to load the receipt';
      try { message = (await response.json())?.message || message; } catch { /* not JSON */ }
      throw new Error(message);
    }
    if (!(response.headers.get('content-type') || '').includes('application/pdf')) {
      throw new Error('Server did not return a PDF');
    }
    return response.blob();
  },
};

// Backward-compatible alias (deprecated — use `donations` instead)
export const donationsApi = donations;



export const dashboard = {
  getOverview: () => extendedApiClient.request('/dashboard/overview'),
  getRecentApplications: (limit?: number) => extendedApiClient.request(`/dashboard/recent-applications${limit ? `?limit=${limit}` : ''}`),
  getRecentPayments: (limit?: number) => extendedApiClient.request(`/dashboard/recent-payments${limit ? `?limit=${limit}` : ''}`),
  getMonthlyTrends: (months?: number) => extendedApiClient.request(`/dashboard/monthly-trends${months ? `?months=${months}` : ''}`),
  getProjectPerformance: () => extendedApiClient.request('/dashboard/project-performance'),
};

// Consolidated organisation-wide reports (Super Admin / State Admin only)
export const consolidatedReports = {
  getOverview: (params?: { startDate?: string; endDate?: string }) => {
    const searchParams = new URLSearchParams();
    if (params?.startDate) searchParams.append('startDate', params.startDate);
    if (params?.endDate) searchParams.append('endDate', params.endDate);
    const qs = searchParams.toString();
    return extendedApiClient.request(`/consolidated-reports/overview${qs ? `?${qs}` : ''}`);
  },
  getSchemes: (params?: { startDate?: string; endDate?: string }) => {
    const searchParams = new URLSearchParams();
    if (params?.startDate) searchParams.append('startDate', params.startDate);
    if (params?.endDate) searchParams.append('endDate', params.endDate);
    const qs = searchParams.toString();
    return extendedApiClient.request(`/consolidated-reports/schemes${qs ? `?${qs}` : ''}`);
  },
  getRegions: (params?: { level?: 'district' | 'area' | 'unit'; startDate?: string; endDate?: string }) => {
    const searchParams = new URLSearchParams();
    if (params?.level) searchParams.append('level', params.level);
    if (params?.startDate) searchParams.append('startDate', params.startDate);
    if (params?.endDate) searchParams.append('endDate', params.endDate);
    const qs = searchParams.toString();
    return extendedApiClient.request(`/consolidated-reports/regions${qs ? `?${qs}` : ''}`);
  },
  getFundsFlow: (months?: number) =>
    extendedApiClient.request(`/consolidated-reports/funds-flow${months ? `?months=${months}` : ''}`),
  getPipeline: () => extendedApiClient.request('/consolidated-reports/pipeline'),
};

export const budgetApi = {
  getOverview: () => extendedApiClient.request('/budget/overview'),
  getProjects: () => extendedApiClient.request('/budget/projects'),
  getSchemes: () => extendedApiClient.request('/budget/schemes'),
  getTransactions: (params?: { limit?: number; status?: string; type?: string; project?: string; scheme?: string }) => {
    const searchParams = new URLSearchParams();
    if (params) {
      Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null) {
          searchParams.append(key, value.toString());
        }
      });
    }
    return extendedApiClient.request(`/budget/transactions${searchParams.toString() ? `?${searchParams.toString()}` : ''}`);
  },
  getMonthlySummary: (params?: { year?: number; months?: number }) => {
    const searchParams = new URLSearchParams();
    if (params) {
      Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null) {
          searchParams.append(key, value.toString());
        }
      });
    }
    return extendedApiClient.request(`/budget/monthly-summary${searchParams.toString() ? `?${searchParams.toString()}` : ''}`);
  },
  getByCategory: () => extendedApiClient.request('/budget/by-category'),
  getAnalytics: () => extendedApiClient.request('/budget/analytics'),
};

export const interviews = {
  getAll: (params?: any) => extendedApiClient.request(`/interviews${params ? `?${new URLSearchParams(params).toString()}` : ''}`),
  schedule: (applicationId: string, data: any) => extendedApiClient.request(`/interviews/schedule/${applicationId}`, { method: 'POST', body: JSON.stringify(data) }),
  update: (applicationId: string, data: any) => extendedApiClient.request(`/interviews/${applicationId}`, { method: 'PUT', body: JSON.stringify(data) }),
  complete: (applicationId: string, data: any) => extendedApiClient.request(`/interviews/${applicationId}/complete`, { method: 'PATCH', body: JSON.stringify(data) }),
  cancel: (applicationId: string, data: any) => extendedApiClient.request(`/interviews/${applicationId}/cancel`, { method: 'PATCH', body: JSON.stringify(data) }),
  getHistory: (applicationId: string) => extendedApiClient.request(`/interviews/history/${applicationId}`),
};

export const payments = {
  getAll: (params?: any) => {
    const searchParams = new URLSearchParams();
    if (params) {
      Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null) {
          searchParams.append(key, value.toString());
        }
      });
    }
    const queryString = searchParams.toString();
    return extendedApiClient.request(`/payments${queryString ? `?${queryString}` : ''}`);
  },
  getById: (id: string) => extendedApiClient.request(`/payments/${id}`),
  update: (id: string, data: any) => extendedApiClient.request(`/payments/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  process: (id: string, data: any) => extendedApiClient.request(`/payments/${id}/process`, { method: 'PATCH', body: JSON.stringify(data) }),
  markAsCompleted: (id: string, data: { paymentDate: string; paymentMethod: string; chequeNumber?: string }) => 
    extendedApiClient.request(`/payments/${id}/complete`, { method: 'PATCH', body: JSON.stringify(data) }),
  export: (params?: any) => {
    const searchParams = new URLSearchParams();
    if (params) {
      Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null) {
          searchParams.append(key, value.toString());
        }
      });
    }
    const queryString = searchParams.toString();
    return extendedApiClient.request(`/payments/export${queryString ? `?${queryString}` : ''}`);
  },
};

export const reports = {
  getByApplication: (applicationId: string, params?: any) => extendedApiClient.request(`/reports/application/${applicationId}${params ? `?${new URLSearchParams(params).toString()}` : ''}`),
  create: (applicationId: string, data: any) => extendedApiClient.request(`/reports/application/${applicationId}`, { method: 'POST', body: JSON.stringify(data) }),
  update: (reportId: string, data: any) => extendedApiClient.request(`/reports/${reportId}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete: (reportId: string, data?: any) => extendedApiClient.request(`/reports/${reportId}`, { method: 'DELETE', body: data ? JSON.stringify(data) : undefined }),
};

// Task Management Module
const toQuery = (params?: Record<string, any>) => {
  if (!params) return '';
  const clean = Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')
  );
  const qs = new URLSearchParams(clean as Record<string, string>).toString();
  return qs ? `?${qs}` : '';
};

export const tasks = {
  getAll: (params?: {
    status?: string;
    priority?: string;
    role?: string;
    assignee?: string;
    search?: string;
    overdue?: boolean;
    open?: boolean;
    sortBy?: string;
    sortOrder?: string;
    page?: number;
    limit?: number;
  }) => extendedApiClient.request(`/tasks${toQuery(params)}`),
  getById: (id: string) => extendedApiClient.request(`/tasks/${id}`),
  getAssignableUsers: (role: string, search?: string) =>
    extendedApiClient.request(`/tasks/assignable-users${toQuery({ role, search })}`),
  create: (data: any) =>
    extendedApiClient.request('/tasks', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: any) =>
    extendedApiClient.request(`/tasks/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete: (id: string) => extendedApiClient.request(`/tasks/${id}`, { method: 'DELETE' }),
  updateStatus: (id: string, status: string, comment?: string) =>
    extendedApiClient.request(`/tasks/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, comment }),
    }),
  addComment: (id: string, text: string) =>
    extendedApiClient.request(`/tasks/${id}/comments`, {
      method: 'POST',
      body: JSON.stringify({ text }),
    }),
  deleteComment: (id: string, commentId: string) =>
    extendedApiClient.request(`/tasks/${id}/comments/${commentId}`, { method: 'DELETE' }),
};

// Admin Reports Module
export const adminReports = {
  getAll: (params?: {
    targetUserType?: string;
    status?: string;
    search?: string;
    district?: string;
    area?: string;
    unit?: string;
    sortBy?: string;
    sortOrder?: string;
    page?: number;
    limit?: number;
  }) =>
    extendedApiClient.request(
      `/admin-reports${params ? `?${new URLSearchParams(params as any).toString()}` : ''}`
    ),
  getById: (id: string) => extendedApiClient.request(`/admin-reports/${id}`),
  create: (data: {
    title: string;
    description?: string;
    targetUserType: string;
    targetLocations?: string[];
    status?: string;
  }) =>
    extendedApiClient.request('/admin-reports', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  update: (id: string, data: any) =>
    extendedApiClient.request(`/admin-reports/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  delete: (id: string) =>
    extendedApiClient.request(`/admin-reports/${id}`, { method: 'DELETE' }),

  // Form Configuration
  getFormConfig: (id: string) =>
    extendedApiClient.request(`/admin-reports/${id}/form-config`),
  updateFormConfig: (id: string, config: any) =>
    extendedApiClient.request(`/admin-reports/${id}/form-config`, {
      method: 'PUT',
      body: JSON.stringify(config),
    }),
  publishFormConfig: (id: string, data: { isPublished: boolean }) =>
    extendedApiClient.request(`/admin-reports/${id}/form-config/publish`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),

  // Submissions
  getSubmissions: (
    id: string,
    params?: {
      district?: string;
      area?: string;
      unit?: string;
      status?: string;
      search?: string;
      page?: number;
      limit?: number;
    }
  ) =>
    extendedApiClient.request(
      `/admin-reports/${id}/submissions${params ? `?${new URLSearchParams(params as any).toString()}` : ''}`
    ),
  getSubmissionStats: (
    id: string,
    params?: { district?: string; area?: string; search?: string }
  ) =>
    extendedApiClient.request(
      `/admin-reports/${id}/submission-stats${params ? `?${new URLSearchParams(params as any).toString()}` : ''}`
    ),
  getNonSubmitters: (
    id: string,
    params?: {
      district?: string;
      area?: string;
      search?: string;
      page?: number;
      limit?: number;
    }
  ) =>
    extendedApiClient.request(
      `/admin-reports/${id}/non-submitters${params ? `?${new URLSearchParams(params as any).toString()}` : ''}`
    ),
  saveDraft: (id: string, data: { formData: any; location?: string }) =>
    extendedApiClient.request(`/admin-reports/${id}/submissions`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),
  submitForm: (id: string, submissionId: string, data?: { formData?: any }) =>
    extendedApiClient.request(
      `/admin-reports/${id}/submissions/${submissionId}/submit`,
      {
        method: 'PATCH',
        body: data ? JSON.stringify(data) : undefined,
      }
    ),
  updateSubmission: (id: string, submissionId: string, data: { formData: any }) =>
    extendedApiClient.request(`/admin-reports/${id}/submissions/${submissionId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  deleteSubmission: (id: string, submissionId: string) =>
    extendedApiClient.request(`/admin-reports/${id}/submissions/${submissionId}`, {
      method: 'DELETE',
    }),
};

// Program Reports Module
export const programReports = {
  getAll: (params?: {
    scheme?: string;
    location?: string;
    submitterRole?: string;
    search?: string;
    from?: string;
    to?: string;
    sortBy?: string;
    sortOrder?: string;
    page?: number;
    limit?: number;
  }) =>
    extendedApiClient.request(
      `/program-reports${params ? `?${new URLSearchParams(params as any).toString()}` : ''}`
    ),
  getById: (id: string) => extendedApiClient.request(`/program-reports/${id}`),
  create: (data: { title: string; news?: string; scheme?: string; photos?: File[] }) => {
    const formData = new FormData();
    formData.append('title', data.title);
    if (data.news) formData.append('news', data.news);
    if (data.scheme) formData.append('scheme', data.scheme);
    (data.photos || []).forEach((file) => formData.append('photos', file));
    return extendedApiClient.request('/program-reports', {
      method: 'POST',
      body: formData,
    });
  },
  update: (id: string, data: { title?: string; news?: string; scheme?: string | null }) =>
    extendedApiClient.request(`/program-reports/${id}`, {
      method: 'PUT',
      body: JSON.stringify({
        ...(data.title !== undefined ? { title: data.title } : {}),
        ...(data.news !== undefined ? { news: data.news } : {}),
        ...(data.scheme !== undefined ? { scheme: data.scheme ?? '' } : {}),
      }),
    }),
  addPhotos: (id: string, photos: File[]) => {
    const formData = new FormData();
    photos.forEach((file) => formData.append('photos', file));
    return extendedApiClient.request(`/program-reports/${id}/photos`, {
      method: 'POST',
      body: formData,
    });
  },
  deletePhoto: (id: string, photoId: string) =>
    extendedApiClient.request(`/program-reports/${id}/photos/${photoId}`, {
      method: 'DELETE',
    }),
  delete: (id: string) =>
    extendedApiClient.request(`/program-reports/${id}`, { method: 'DELETE' }),
};

// RBAC Management
export const rbac = {
  // Role Management
  getRoles: (params?: { category?: string; type?: string; isActive?: boolean }) => 
    extendedApiClient.request(`/rbac/roles${params ? `?${new URLSearchParams(params as any).toString()}` : ''}`),
  getRoleById: (id: string) => extendedApiClient.request(`/rbac/roles/${id}`),
  getRoleHierarchy: () => extendedApiClient.request('/rbac/roles/hierarchy'),
  createRole: (data: any) => extendedApiClient.request('/rbac/roles', { method: 'POST', body: JSON.stringify(data) }),
  updateRole: (id: string, data: any) => extendedApiClient.request(`/rbac/roles/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deleteRole: (id: string) => extendedApiClient.request(`/rbac/roles/${id}`, { method: 'DELETE' }),
  getUsersWithRole: (roleId: string, includeExpired?: boolean) => 
    extendedApiClient.request(`/rbac/roles/${roleId}/users${includeExpired ? '?includeExpired=true' : ''}`),
  
  // Permission Management
  getPermissions: (params?: { module?: string; category?: string; scope?: string; securityLevel?: string }) => 
    extendedApiClient.request(`/rbac/permissions${params ? `?${new URLSearchParams(params as any).toString()}` : ''}`),
  getPermissionById: (id: string) => extendedApiClient.request(`/rbac/permissions/${id}`),
  
  // User Role Assignment
  assignRole: (userId: string, data: { roleId: string; reason?: string; validUntil?: string; isPrimary?: boolean; isTemporary?: boolean; scope?: any }) => 
    extendedApiClient.request(`/rbac/users/${userId}/roles`, { method: 'POST', body: JSON.stringify(data) }),
  removeRole: (userId: string, roleId: string, reason?: string) => 
    extendedApiClient.request(`/rbac/users/${userId}/roles/${roleId}`, { method: 'DELETE', body: JSON.stringify({ reason }) }),
  getUserRoles: (userId: string) => extendedApiClient.request(`/rbac/users/${userId}/roles`),
  getUserPermissions: (userId: string) => extendedApiClient.request(`/rbac/users/${userId}/permissions`),
  checkPermission: (userId: string, permission: string, context?: any) => 
    extendedApiClient.request(`/rbac/users/${userId}/check-permission`, { 
      method: 'POST', 
      body: JSON.stringify({ permission, context }) 
    }),
  
  // User Role Permission Management
  addPermissionToUserRole: (userRoleId: string, data: { permissionId: string; reason: string; expiresAt?: string }) => 
    extendedApiClient.request(`/rbac/user-roles/${userRoleId}/permissions`, { method: 'POST', body: JSON.stringify(data) }),
  restrictPermissionFromUserRole: (userRoleId: string, data: { permissionId: string; reason: string; expiresAt?: string }) => 
    extendedApiClient.request(`/rbac/user-roles/${userRoleId}/restrictions`, { method: 'POST', body: JSON.stringify(data) }),
  
  // System Management
  initializeRBAC: () => extendedApiClient.request('/rbac/initialize', { method: 'POST' }),
  getStats: () => extendedApiClient.request('/rbac/stats'),
  cleanupExpired: () => extendedApiClient.request('/rbac/cleanup', { method: 'POST' }),
  exportRoles: (params?: any) => extendedApiClient.request(buildExportUrl('/rbac/roles/export', params)),
};

// Master Data Types
export interface MasterData {
  id: string;
  type: 'scheme_stages' | 'project_stages' | 'application_stages' | 'distribution_timeline_templates' | 'status_configurations';
  category?: string;
  name: string;
  description?: string;
  configuration: {
    stages?: Array<{
      name: string;
      description?: string;
      order: number;
      isRequired: boolean;
      allowedRoles: string[];
      estimatedDuration?: number;
      autoTransition?: boolean;
      transitionConditions?: string;
      color?: string;
      icon?: string;
    }>;
    distributionSteps?: Array<{
      description: string;
      percentage: number;
      daysFromApproval: number;
      isAutomatic?: boolean;
      requiresVerification?: boolean;
      notes?: string;
    }>;
    settings?: {
      enableNotifications?: boolean;
      enablePublicTracking?: boolean;
      autoProgressCalculation?: boolean;
      requireApprovalForUpdates?: boolean;
    };
  };
  scope: 'global' | 'state' | 'district' | 'area' | 'unit' | 'project_specific' | 'scheme_specific';
  targetRegions?: Array<{
    id: string;
    name: string;
    type: string;
    code: string;
  }>;
  targetProjects?: Array<{
    id: string;
    name: string;
    code: string;
  }>;
  targetSchemes?: Array<{
    id: string;
    name: string;
    code: string;
  }>;
  status: 'draft' | 'active' | 'inactive' | 'archived';
  version: string;
  effectiveFrom: string;
  effectiveTo?: string;
  usageCount: number;
  lastUsed?: string;
  tags: string[];
  isEffective: boolean;
  createdBy: {
    id: string;
    name: string;
    email: string;
  };
  updatedBy?: {
    id: string;
    name: string;
    email: string;
  };
  createdAt: string;
  updatedAt: string;
}

// Add master data methods to ExtendedApiClient
class MasterDataApiClient extends ExtendedApiClient {
  // Master Data Methods
  async getMasterData(params?: {
    page?: number;
    limit?: number;
    type?: string;
    category?: string;
    scope?: string;
    status?: string;
    search?: string;
  }): Promise<ApiResponse<{
    masterData: MasterData[];
    pagination: {
      current: number;
      pages: number;
      total: number;
      limit: number;
    };
  }>> {
    const searchParams = new URLSearchParams();
    
    if (params) {
      Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null) {
          searchParams.append(key, value.toString());
        }
      });
    }

    const endpoint = `/master-data${searchParams.toString() ? `?${searchParams.toString()}` : ''}`;
    return this.request(endpoint);
  }

  async getMasterDataById(id: string): Promise<ApiResponse<{ masterData: MasterData }>> {
    return this.request(`/master-data/${id}`);
  }

  async getMasterDataByType(type: string, params?: {
    category?: string;
    scope?: string;
  }): Promise<ApiResponse<{ masterData: MasterData[] }>> {
    const searchParams = new URLSearchParams();
    
    if (params) {
      Object.entries(params).forEach(([key, value]) => {
        if (value !== undefined && value !== null) {
          searchParams.append(key, value.toString());
        }
      });
    }

    const endpoint = `/master-data/type/${type}${searchParams.toString() ? `?${searchParams.toString()}` : ''}`;
    return this.request(endpoint);
  }

  async createMasterData(masterDataData: Partial<MasterData>): Promise<ApiResponse<{ masterData: MasterData }>> {
    return this.request('/master-data', {
      method: 'POST',
      body: JSON.stringify(masterDataData),
    });
  }

  async updateMasterData(id: string, masterDataData: Partial<MasterData>): Promise<ApiResponse<{ masterData: MasterData }>> {
    return this.request(`/master-data/${id}`, {
      method: 'PUT',
      body: JSON.stringify(masterDataData),
    });
  }

  async deleteMasterData(id: string): Promise<ApiResponse<null>> {
    return this.request(`/master-data/${id}`, {
      method: 'DELETE',
    });
  }

  async cloneMasterData(id: string): Promise<ApiResponse<{ masterData: MasterData }>> {
    return this.request(`/master-data/${id}/clone`, {
      method: 'POST',
    });
  }

  // Project Status Update Methods
  async addProjectStatusUpdate(projectId: string, statusUpdateData: {
    stage: string;
    status: string;
    description: string;
    remarks?: string;
    attachments?: Array<{
      name: string;
      url: string;
      type: string;
    }>;
  }): Promise<ApiResponse<{ project: Project }>> {
    return this.request(`/projects/${projectId}/status-update`, {
      method: 'POST',
      body: JSON.stringify(statusUpdateData),
    });
  }

  async updateProjectStatusUpdate(projectId: string, updateId: string, statusUpdateData: {
    stage?: string;
    status?: string;
    description?: string;
    remarks?: string;
    attachments?: Array<{
      name: string;
      url: string;
      type: string;
    }>;
    isVisible?: boolean;
  }): Promise<ApiResponse<{ project: Project }>> {
    return this.request(`/projects/${projectId}/status-update/${updateId}`, {
      method: 'PUT',
      body: JSON.stringify(statusUpdateData),
    });
  }

  async deleteProjectStatusUpdate(projectId: string, updateId: string): Promise<ApiResponse<null>> {
    return this.request(`/projects/${projectId}/status-update/${updateId}`, {
      method: 'DELETE',
    });
  }

  async getProjectStatusConfiguration(projectId: string): Promise<ApiResponse<{ statusConfiguration: any }>> {
    return this.request(`/projects/${projectId}/status-configuration`);
  }

  async updateProjectStatusConfiguration(projectId: string, configData: {
    stages: Array<{
      name: string;
      description?: string;
      order: number;
      isRequired: boolean;
      allowedRoles: string[];
      estimatedDuration?: number;
    }>;
    enablePublicTracking?: boolean;
    notificationSettings?: any;
  }): Promise<ApiResponse<{ project: Project }>> {
    return this.request(`/projects/${projectId}/status-configuration`, {
      method: 'PUT',
      body: JSON.stringify(configData),
    });
  }
}

// Create master data API client instance
const masterDataApiClient = new MasterDataApiClient(API_BASE_URL);

export const masterData = {
  getAll: (params?: any) => masterDataApiClient.getMasterData(params),
  getById: (id: string) => masterDataApiClient.getMasterDataById(id),
  getByType: (type: string, params?: any) => masterDataApiClient.getMasterDataByType(type, params),
  create: (data: Partial<MasterData>) => masterDataApiClient.createMasterData(data),
  update: (id: string, data: Partial<MasterData>) => masterDataApiClient.updateMasterData(id, data),
  delete: (id: string) => masterDataApiClient.deleteMasterData(id),
  clone: (id: string) => masterDataApiClient.cloneMasterData(id),
};

// Enhanced projects API with status updates
export const projectsEnhanced = {
  ...projects,
  addStatusUpdate: (projectId: string, data: any) => masterDataApiClient.addProjectStatusUpdate(projectId, data),
  updateStatusUpdate: (projectId: string, updateId: string, data: any) => masterDataApiClient.updateProjectStatusUpdate(projectId, updateId, data),
  deleteStatusUpdate: (projectId: string, updateId: string) => masterDataApiClient.deleteProjectStatusUpdate(projectId, updateId),
  getStatusConfiguration: (projectId: string) => masterDataApiClient.getProjectStatusConfiguration(projectId),
  updateStatusConfiguration: (projectId: string, data: any) => masterDataApiClient.updateProjectStatusConfiguration(projectId, data),
};

// Website Management API
export const website = {
  // Settings
  getSettings: () => apiClient.request('/website/settings'),
  getPublicSettings: () => apiClient.request('/website/public-settings'),
  updateSettings: (data: any) => apiClient.request('/website/settings', {
    method: 'PUT',
    body: JSON.stringify(data)
  }),
  uploadPopupImage: (formData: FormData) => apiClient.request('/website/settings/popup-image', {
    method: 'PUT',
    body: formData,
    headers: {}
  }),
  uploadAboutImage: (formData: FormData) => apiClient.request('/website/settings/about-image', {
    method: 'PUT',
    body: formData,
    headers: {}
  }),
  addCounter: (data: any) => apiClient.request('/website/settings/counter', {
    method: 'POST',
    body: JSON.stringify(data)
  }),
  updateCounter: (id: string, data: any) => apiClient.request(`/website/settings/counter/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data)
  }),
  deleteCounter: (id: string) => apiClient.request(`/website/settings/counter/${id}`, {
    method: 'DELETE'
  }),

  // Events (stored as news-events; the module used to hold news too)
  getAllNews: (params?: any) => {
    const query = params ? `?${new URLSearchParams(params).toString()}` : '';
    return apiClient.request(`/news-events${query}`);
  },
  getPublicNews: (params?: any) => {
    const query = params ? `?${new URLSearchParams(params).toString()}` : '';
    return apiClient.request(`/news-events/public${query}`);
  },
  getNewsById: (id: string) => apiClient.request(`/news-events/${id}`),
  // Public detail view. The admin `/news-events/:id` route sits behind the
  // blanket authenticate that app.js mounts at bare '/api', so an anonymous
  // visitor reading a story has to come through the '/public/' path.
  getPublicNewsById: (id: string) => apiClient.request(`/news-events/public/${id}`),
  createNews: (formData: FormData) => apiClient.request('/news-events', {
    method: 'POST',
    body: formData,
    headers: {} // Let browser set Content-Type for FormData
  }),
  updateNews: (id: string, formData: FormData) => apiClient.request(`/news-events/${id}`, {
    method: 'PUT',
    body: formData,
    headers: {}
  }),
  deleteNews: (id: string) => apiClient.request(`/news-events/${id}`, {
    method: 'DELETE'
  }),

  // Brochures
  getAllBrochures: (params?: any) => {
    const query = params ? `?${new URLSearchParams(params).toString()}` : '';
    return apiClient.request(`/brochures${query}`);
  },
  getPublicBrochures: (params?: any) => {
    const query = params ? `?${new URLSearchParams(params).toString()}` : '';
    return apiClient.request(`/brochures/public${query}`);
  },
  getBrochureById: (id: string) => apiClient.request(`/brochures/${id}`),
  createBrochure: (formData: FormData) => apiClient.request('/brochures', {
    method: 'POST',
    body: formData,
    headers: {}
  }),
  updateBrochure: (id: string, formData: FormData) => apiClient.request(`/brochures/${id}`, {
    method: 'PUT',
    body: formData,
    headers: {}
  }),
  deleteBrochure: (id: string) => apiClient.request(`/brochures/${id}`, {
    method: 'DELETE'
  }),
  trackDownload: (id: string) => apiClient.request(`/brochures/${id}/download`, {
    method: 'POST'
  }),

  // Partners
  getAllPartners: (params?: any) => {
    const query = params ? `?${new URLSearchParams(params).toString()}` : '';
    return apiClient.request(`/partners${query}`);
  },
  getPublicPartners: () => apiClient.request('/partners/public'),
  getPartnerById: (id: string) => apiClient.request(`/partners/${id}`),
  createPartner: (formData: FormData) => apiClient.request('/partners', {
    method: 'POST',
    body: formData,
    headers: {}
  }),
  updatePartner: (id: string, formData: FormData) => apiClient.request(`/partners/${id}`, {
    method: 'PUT',
    body: formData,
    headers: {}
  }),
  deletePartner: (id: string) => apiClient.request(`/partners/${id}`, {
    method: 'DELETE'
  }),
  exportPartners: (params?: any) => apiClient.request(buildExportUrl('/partners/export', params)),

  // Aggregated public home content (resolved by hostname/franchise)
  getHome: () => apiClient.request('/website/home'),

  // Public filterable projects hub
  getPublicProjects: (params?: any) => {
    const query = params ? `?${new URLSearchParams(params).toString()}` : '';
    return apiClient.request(`/website/projects${query}`);
  },
  getPublicSchemes: (params?: any) =>
    apiClient.request(`/website/schemes${params ? `?${new URLSearchParams(params)}` : ''}`),
};

// Dynamic Website Pages API (admin page builder + public rendering)
export const sitePages = {
  // Public
  getPublicList: () => apiClient.request('/site-pages/public'),
  getPublicBySlug: (slug: string) => apiClient.request(`/site-pages/public/${slug}`),
  // Admin
  getAll: (params?: any) => {
    const query = params ? `?${new URLSearchParams(params).toString()}` : '';
    return apiClient.request(`/site-pages${query}`);
  },
  getById: (id: string) => apiClient.request(`/site-pages/${id}`),
  create: (data: any) => apiClient.request('/site-pages', {
    method: 'POST',
    body: JSON.stringify(data)
  }),
  update: (id: string, data: any) => apiClient.request(`/site-pages/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data)
  }),
  delete: (id: string) => apiClient.request(`/site-pages/${id}`, {
    method: 'DELETE'
  }),
  uploadImage: (formData: FormData) => apiClient.request('/site-pages/upload-image', {
    method: 'POST',
    body: formData,
    headers: {}
  })
};

// Project detail pages (admin builder + public rendering)
export const projectPages = {
  // Public
  getPublicBySlug: (slug: string) => apiClient.request(`/project-pages/public/${slug}`),
  getPublicLocation: (slug: string, locationSlug: string) =>
    apiClient.request(`/project-pages/public/${encodeURIComponent(slug)}/locations/${encodeURIComponent(locationSlug)}`),
  // Admin
  getAll: () => apiClient.request('/project-pages'),
  /** Set the order projects appear in on the public site; `order` is every project id, first to last. */
  reorder: (order: string[]) => apiClient.request('/project-pages/order', {
    method: 'PUT',
    body: JSON.stringify({ order })
  }),
  getByProject: (projectId: string) => apiClient.request(`/project-pages/${projectId}`),
  /** Place search for the location map (OpenStreetMap, India only; 'kerala' keeps results inside Kerala). */
  searchPlaces: (q: string, region: 'kerala' | 'india') =>
    apiClient.request(`/project-pages/geocode/search?${new URLSearchParams({ q, region })}`),
  /** Name of the place at a point dropped on the location map. */
  reversePlace: (lat: number, lng: number) =>
    apiClient.request(`/project-pages/geocode/reverse?${new URLSearchParams({ lat: String(lat), lng: String(lng) })}`),
  save: (projectId: string, data: any) => apiClient.request(`/project-pages/${projectId}`, {
    method: 'PUT',
    body: JSON.stringify(data)
  }),
  delete: (projectId: string) => apiClient.request(`/project-pages/${projectId}`, {
    method: 'DELETE'
  })
};

// Scheme detail pages (mirrors projectPages; see api/src/routes/schemePageRoutes.js)
export const schemePages = {
  // Public
  getPublicBySlug: (slug: string) => apiClient.request(`/scheme-pages/public/${slug}`),
  // Admin
  getAll: () => apiClient.request('/scheme-pages'),
  getByScheme: (schemeId: string) => apiClient.request(`/scheme-pages/${schemeId}`),
  save: (schemeId: string, data: any) => apiClient.request(`/scheme-pages/${schemeId}`, {
    method: 'PUT',
    body: JSON.stringify(data)
  }),
  delete: (schemeId: string) => apiClient.request(`/scheme-pages/${schemeId}`, {
    method: 'DELETE'
  })
};

// Banners API
export const banners = {
  getAll: () => apiClient.request('/banners'),
  getPublic: () => apiClient.request('/banners/public'),
  getById: (id: string) => apiClient.request(`/banners/${id}`),
  create: (formData: FormData) => apiClient.request('/banners', {
    method: 'POST',
    body: formData,
    headers: {}
  }),
  update: (id: string, formData: FormData) => apiClient.request(`/banners/${id}`, {
    method: 'PUT',
    body: formData,
    headers: {}
  }),
  delete: (id: string) => apiClient.request(`/banners/${id}`, {
    method: 'DELETE'
  })
};

// FAQ API
export const faqs = {
  getPublic: () => apiClient.request('/faqs/public'),
  getAll: (params?: any) => {
    const query = params ? `?${new URLSearchParams(params).toString()}` : '';
    return apiClient.request(`/faqs${query}`);
  },
  create: (data: any) => apiClient.request('/faqs', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: string, data: any) => apiClient.request(`/faqs/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete: (id: string) => apiClient.request(`/faqs/${id}`, { method: 'DELETE' }),
};

// Gallery API
export const gallery = {
  getPublic: (params?: any) => {
    const query = params ? `?${new URLSearchParams(params).toString()}` : '';
    return apiClient.request(`/gallery/public${query}`);
  },
  getPublicById: (id: string) => apiClient.request(`/gallery/public/${id}`),
  getAll: (params?: any) => {
    const query = params ? `?${new URLSearchParams(params).toString()}` : '';
    return apiClient.request(`/gallery${query}`);
  },
  getById: (id: string) => apiClient.request(`/gallery/${id}`),
  create: (formData: FormData) => apiClient.request('/gallery', { method: 'POST', body: formData, headers: {} }),
  update: (id: string, formData: FormData) => apiClient.request(`/gallery/${id}`, { method: 'PUT', body: formData, headers: {} }),
  delete: (id: string) => apiClient.request(`/gallery/${id}`, { method: 'DELETE' }),
};

// Videos API
export const videos = {
  getPublic: (params?: any) => {
    const query = params ? `?${new URLSearchParams(params).toString()}` : '';
    return apiClient.request(`/videos/public${query}`);
  },
  getAll: (params?: any) => {
    const query = params ? `?${new URLSearchParams(params).toString()}` : '';
    return apiClient.request(`/videos${query}`);
  },
  create: (formData: FormData) => apiClient.request('/videos', { method: 'POST', body: formData, headers: {} }),
  update: (id: string, formData: FormData) => apiClient.request(`/videos/${id}`, { method: 'PUT', body: formData, headers: {} }),
  delete: (id: string) => apiClient.request(`/videos/${id}`, { method: 'DELETE' }),
};

// Media coverage API
export const media = {
  getPublic: () => apiClient.request('/media/public'),
  getAll: (params?: any) => {
    const query = params ? `?${new URLSearchParams(params).toString()}` : '';
    return apiClient.request(`/media${query}`);
  },
  create: (formData: FormData) => apiClient.request('/media', { method: 'POST', body: formData, headers: {} }),
  update: (id: string, formData: FormData) => apiClient.request(`/media/${id}`, { method: 'PUT', body: formData, headers: {} }),
  delete: (id: string) => apiClient.request(`/media/${id}`, { method: 'DELETE' }),
};

// Testimonials API (home page band + project pages)
export const testimonials = {
  getPublic: () => apiClient.request('/testimonials/public'),
  getAll: (params?: any) => {
    const query = params ? `?${new URLSearchParams(params).toString()}` : '';
    return apiClient.request(`/testimonials${query}`);
  },
  create: (formData: FormData) => apiClient.request('/testimonials', { method: 'POST', body: formData, headers: {} }),
  update: (id: string, formData: FormData) => apiClient.request(`/testimonials/${id}`, { method: 'PUT', body: formData, headers: {} }),
  delete: (id: string) => apiClient.request(`/testimonials/${id}`, { method: 'DELETE' }),
};

// Blogs API
export const blogs = {
  getPublic: (params?: any) => {
    const query = params ? `?${new URLSearchParams(params).toString()}` : '';
    return apiClient.request(`/blogs/public${query}`);
  },
  getPublicBySlug: (slug: string) => apiClient.request(`/blogs/public/${slug}`),
  getAll: (params?: any) => {
    const query = params ? `?${new URLSearchParams(params).toString()}` : '';
    return apiClient.request(`/blogs${query}`);
  },
  getById: (id: string) => apiClient.request(`/blogs/${id}`),
  create: (formData: FormData) => apiClient.request('/blogs', { method: 'POST', body: formData, headers: {} }),
  update: (id: string, formData: FormData) => apiClient.request(`/blogs/${id}`, { method: 'PUT', body: formData, headers: {} }),
  delete: (id: string) => apiClient.request(`/blogs/${id}`, { method: 'DELETE' }),
};

// Contact messages API
export const contactMessages = {
  submit: (data: any) => apiClient.request('/contact-messages/public', { method: 'POST', body: JSON.stringify(data) }),
  getAll: (params?: any) => {
    const query = params ? `?${new URLSearchParams(params).toString()}` : '';
    return apiClient.request(`/contact-messages${query}`);
  },
  updateStatus: (id: string, data: any) => apiClient.request(`/contact-messages/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete: (id: string) => apiClient.request(`/contact-messages/${id}`, { method: 'DELETE' }),
};

// Volunteers API
export const volunteers = {
  submit: (data: any) => apiClient.request('/volunteers/public', { method: 'POST', body: JSON.stringify(data) }),
  getAll: (params?: any) => {
    const query = params ? `?${new URLSearchParams(params).toString()}` : '';
    return apiClient.request(`/volunteers${query}`);
  },
  updateStatus: (id: string, data: any) => apiClient.request(`/volunteers/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  delete: (id: string) => apiClient.request(`/volunteers/${id}`, { method: 'DELETE' }),
};

// Online donations (Easebuzz hosted checkout)
export interface OnlinePaymentStatus {
  txnid: string;
  /** Easebuzz status: success, failure, usercancelled, dropped, bounced, pending, initiated… */
  status: string;
  /** True once the status will not change on its own. */
  final: boolean;
  amount: number;
  mode: string | null;
  easepayid: string | null;
  donationNumber: string | null;
  /** Set when the payment was a sponsor's "Pay now" for a Sponsor a Case pledge. */
  sponsorNumber?: number | null;
  createdAt: string;
}

/** Fundraising goal from Website Settings → Donation, with gateway donations raised towards it. */
export interface DonationGoal {
  enabled: boolean;
  title?: string;
  target?: number;
  /** Gateway + manual entries. */
  raised?: number;
  onlineRaised?: number;
  manualRaised?: number;
  /** Gateway payments only. */
  donations?: number;
}

export const onlinePayments = {
  config: () => apiClient.request<{ enabled: boolean }>('/easebuzz/config'),
  goal: () => apiClient.request<DonationGoal>('/easebuzz/goal'),
  /** `pan` is required by the API for amounts above ₹50,000. `anonymous` keeps the name off the public donors list. */
  initiate: (data: { amount: number; name: string; email: string; phone: string; pan?: string; anonymous?: boolean; sponsorship?: string }) =>
    apiClient.request<{ txnid: string; checkoutUrl: string }>('/easebuzz/initiate', { method: 'POST', body: JSON.stringify(data) }),
  status: (txnid: string) => apiClient.request<OnlinePaymentStatus>(`/easebuzz/status/${encodeURIComponent(txnid)}`),
  /** PDF receipt for a successful donation. */
  receipt: async (txnid: string): Promise<Blob> => {
    const baseUrl = import.meta.env.VITE_API_URL || '/api/v1';
    const headers: Record<string, string> = {};
    const slug = getFranchiseSlug();
    if (slug) headers['X-Franchise-Slug'] = slug;
    const response = await fetch(`${baseUrl}/easebuzz/receipt/${encodeURIComponent(txnid)}`, { headers });
    if (!response.ok) throw new Error('Could not download the receipt');
    return response.blob();
  },
};

// Donation page (/donate) — public page + admin builder
export type DonationCampaignTotals = Pick<
  DonationCampaign,
  'raised' | 'onlineRaised' | 'manualRaised' | 'manualEntries' | 'donations' | 'donors' | 'average' | 'highest' | 'lastDonationAt'
>;
export interface ContributionsResult {
  contributions: ManualContribution[];
  totals: DonationCampaignTotals;
}

export const donatePage = {
  getPublic: () => apiClient.request<PublicDonatePage>('/donate-page/public'),
  donors: (page: number) => apiClient.request<PublicDonorsPage>(`/donate-page/public/donors?page=${page}`),
  get: () => apiClient.request<{
    page: DonatePageRecord;
    exists: boolean;
    campaign: { goalEnabled: boolean; goalAmount: number; goalTitle: string; goalStartDate: string | null; goalEndDate: string | null };
    contributions: ManualContribution[];
    totals: DonationCampaignTotals;
    onlineEnabled: boolean;
  }>('/donate-page'),
  save: (data: Partial<DonatePageRecord> & { campaign?: Record<string, unknown> }) =>
    apiClient.request<DonatePageRecord>('/donate-page', { method: 'PUT', body: JSON.stringify(data) }),
  // Money received outside the gateway; each call returns the list and fresh totals
  addContribution: (data: ManualContributionInput) =>
    apiClient.request<ContributionsResult>('/donate-page/contributions', { method: 'POST', body: JSON.stringify(data) }),
  updateContribution: (id: string, data: ManualContributionInput) =>
    apiClient.request<ContributionsResult>(`/donate-page/contributions/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  removeContribution: (id: string) =>
    apiClient.request<ContributionsResult>(`/donate-page/contributions/${id}`, { method: 'DELETE' }),
};

// "Sponsor a Case" table on /donate — public table + sponsor form, admin table and submissions
export const sponsorCases = {
  getPublic: () => apiClient.request<PublicSponsorCases | null>('/sponsor-cases/public'),
  nextNumber: () => apiClient.request<{ sponsorNumber: number }>('/sponsor-cases/public/next-number'),
  sponsor: (data: SponsorshipInput) =>
    apiClient.request<SponsorshipResult>('/sponsor-cases/public/sponsor', { method: 'POST', body: JSON.stringify(data) }),
  get: () => apiClient.request<AdminSponsorCases>('/sponsor-cases'),
  save: (data: Partial<SponsorCaseTable>) =>
    apiClient.request<SponsorCaseTable>('/sponsor-cases', { method: 'PUT', body: JSON.stringify(data) }),
  sponsorships: (params: { page?: number; limit?: number; status?: string; q?: string }) => {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== '') query.set(key, String(value));
    });
    return apiClient.request<SponsorshipsPage>(`/sponsor-cases/sponsorships?${query.toString()}`);
  },
  addOffline: (data: OfflineSponsorInput & { rowId: string }) =>
    apiClient.request<Sponsorship>('/sponsor-cases/sponsorships/offline', { method: 'POST', body: JSON.stringify(data) }),
  updateOffline: (id: string, data: OfflineSponsorInput) =>
    apiClient.request<Sponsorship>(`/sponsor-cases/sponsorships/offline/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  updateSponsorship: (id: string, status: SponsorshipStatus) =>
    apiClient.request<Sponsorship>(`/sponsor-cases/sponsorships/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }),
  removeSponsorship: (id: string) =>
    apiClient.request<null>(`/sponsor-cases/sponsorships/${id}`, { method: 'DELETE' }),
  /** The admin list as an Excel or PDF file, with the same status filter and search. */
  exportSponsorships: async (format: 'xlsx' | 'pdf', params: { status?: string; q?: string }): Promise<{ blob: Blob; filename: string }> => {
    const baseUrl = import.meta.env.VITE_API_URL || '/api/v1';
    const query = new URLSearchParams({ format });
    Object.entries(params).forEach(([key, value]) => {
      if (value) query.set(key, value);
    });
    const franchiseFilter = localStorage.getItem('crossFranchiseFilter');
    if (franchiseFilter) query.set('franchiseFilter', franchiseFilter);
    const headers: Record<string, string> = { Authorization: `Bearer ${localStorage.getItem('token')}` };
    const slug = getFranchiseSlug();
    if (slug) headers['X-Franchise-Slug'] = slug;
    const response = await fetch(`${baseUrl}/sponsor-cases/sponsorships/export?${query.toString()}`, { headers });
    const type = response.headers.get('content-type') || '';
    if (!response.ok || type.includes('json') || type.includes('html')) {
      let message = 'Could not export sponsorships';
      if (type.includes('json')) message = (await response.json().catch(() => null))?.message || message;
      throw new Error(message);
    }
    // Named here: Content-Disposition is not readable cross-origin (not a CORS-exposed header).
    const day = new Date().toLocaleDateString('en-CA');
    return { blob: await response.blob(), filename: `sponsorships-${params.status || 'all'}-${day}.${format}` };
  },
};

// ── Event registrations (replaces the Google Forms used for event sign-ups) ──
// Keep in sync with api/src/controllers/eventRegistrationController.js

export type RegistrationStatus = 'registered' | 'confirmed' | 'attended' | 'cancelled';
/** open = taking registrations; upcoming = opens later; closed = switched off or past closing; full = no seats left */
export type RegistrationFormState = 'open' | 'upcoming' | 'closed' | 'full';
export type CollectEmail = 'hidden' | 'optional' | 'required';

export interface RegistrationField {
  id: number;
  label: string;
  type: string;
  required: boolean;
  enabled: boolean;
  placeholder?: string;
  helpText?: string;
  options?: string[];
  validation?: { min?: number; max?: number; minLength?: number; maxLength?: number };
  conditionalLogic?: { field: number; operator: string; value: string; action?: 'show' | 'hide' };
}

export interface RegistrationPage {
  id: number;
  title: string;
  description?: string;
  fields: RegistrationField[];
}

export interface RegistrationEventRef {
  _id: string;
  title: string;
  imageUrl?: string;
  publishDate?: string;
  status?: string;
  category?: string;
}

export interface RegistrationFormSettings {
  enabled: boolean;
  title: string;
  description: string;
  opensAt?: string | null;
  closesAt?: string | null;
  capacity: number;
  collectEmail: CollectEmail;
  allowDuplicatePhone: boolean;
  confirmationMessage: string;
  showOnEventPage: boolean;
  showOnHomePage: boolean;
}

export interface RegistrationCounts {
  total: number;
  registered: number;
  confirmed: number;
  attended: number;
  cancelled: number;
  today: number;
  last: string | null;
}

export interface AdminRegistrationForm extends RegistrationFormSettings {
  _id: string;
  /** The event's own dates and venue (set in Events); eventEndDate only for multi-day events */
  eventDate: string | null;
  eventEndDate: string | null;
  venue: string;
  /** null when the event was deleted after the form was made */
  event: RegistrationEventRef | null;
  pages?: RegistrationPage[];
  seatsTaken: number;
  seatsLeft: number | null;
  state: RegistrationFormState;
  counts: RegistrationCounts;
  createdAt: string;
  updatedAt: string;
}

export interface RegistrationEventOption extends RegistrationEventRef {
  formId: string | null;
}

export interface EventRegistrationEntry {
  _id: string;
  registrationNumber: number;
  name: string;
  phone: string;
  email: string;
  answers: Record<string, unknown>;
  status: RegistrationStatus;
  statusChangedAt?: string;
  statusChangedBy?: { _id: string; name: string } | null;
  adminNotes: string;
  source: 'website' | 'admin';
  createdAt: string;
}

export interface RegistrationListParams {
  page?: number;
  limit?: number;
  status?: string;
  source?: string;
  q?: string;
  from?: string;
  to?: string;
  sort?: string;
  order?: 'asc' | 'desc';
  /** JSON of FormRules */
  formRules?: string;
}

export interface RegistrationListResult {
  registrations: EventRegistrationEntry[];
  pagination: { page: number; limit: number; total: number; pages: number };
  counts: RegistrationCounts;
  seatsLeft: number | null;
}

export interface PublicRegistrationForm {
  _id: string;
  eventId: string;
  title: string;
  description: string;
  eventDate: string | null;
  eventEndDate: string | null;
  venue: string;
  opensAt: string | null;
  closesAt: string | null;
  state: RegistrationFormState;
  seatsLeft: number | null;
  collectEmail: CollectEmail;
  showOnEventPage: boolean;
  /** Left out of the home page list */
  pages?: RegistrationPage[];
  event: { _id: string; title: string; imageUrl: string; publishDate: string | null };
}

export interface RegistrationInput {
  name: string;
  phone: string;
  email?: string;
  answers: Record<string, unknown>;
  /** Honeypot, always empty for people */
  website?: string;
}

export interface RegistrationResult {
  registrationNumber: number;
  name: string;
  eventTitle: string;
  confirmationMessage: string;
}

const registrationQuery = (params: object) => {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') query.set(key, String(value));
  });
  return query.toString();
};

export const eventRegistrations = {
  // Public website
  publicList: () => apiClient.request<{ registrations: PublicRegistrationForm[] }>('/event-registrations/public'),
  publicForm: (eventId: string) =>
    apiClient.request<{ registration: PublicRegistrationForm | null }>(`/event-registrations/public/event/${encodeURIComponent(eventId)}`),
  register: (eventId: string, data: RegistrationInput) =>
    apiClient.request<RegistrationResult>(`/event-registrations/public/event/${encodeURIComponent(eventId)}/register`, {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  // Admin
  events: () => apiClient.request<{ events: RegistrationEventOption[] }>('/event-registrations/events'),
  forms: () => apiClient.request<{ forms: AdminRegistrationForm[] }>('/event-registrations/forms'),
  createForm: (event: string, copyFrom?: string) =>
    apiClient.request<{ form: AdminRegistrationForm }>('/event-registrations/forms', {
      method: 'POST',
      body: JSON.stringify({ event, ...(copyFrom && { copyFrom }) }),
    }),
  getForm: (id: string) =>
    apiClient.request<{ form: AdminRegistrationForm; questions: ApplicationQuestionField[] }>(`/event-registrations/forms/${id}`),
  updateForm: (id: string, data: Partial<RegistrationFormSettings> & { pages?: RegistrationPage[] }) =>
    apiClient.request<{ form: AdminRegistrationForm; questions: ApplicationQuestionField[] }>(`/event-registrations/forms/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),
  deleteForm: (id: string) =>
    apiClient.request<{ deletedRegistrations: number }>(`/event-registrations/forms/${id}`, { method: 'DELETE' }),
  registrations: (id: string, params: RegistrationListParams) =>
    apiClient.request<RegistrationListResult>(`/event-registrations/forms/${id}/registrations?${registrationQuery(params)}`),
  bulkStatus: (id: string, ids: string[], status: RegistrationStatus) =>
    apiClient.request<{ updated: number }>(`/event-registrations/forms/${id}/registrations/status`, {
      method: 'PATCH',
      body: JSON.stringify({ ids, status }),
    }),
  updateRegistration: (registrationId: string, data: { status?: RegistrationStatus; adminNotes?: string }) =>
    apiClient.request<{ registration: EventRegistrationEntry }>(`/event-registrations/registrations/${registrationId}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    }),
  deleteRegistration: (registrationId: string) =>
    apiClient.request<null>(`/event-registrations/registrations/${registrationId}`, { method: 'DELETE' }),
  /** The filtered list (all pages) as an Excel file. */
  exportRegistrations: async (id: string, params: RegistrationListParams): Promise<Blob> => {
    const baseUrl = import.meta.env.VITE_API_URL || '/api/v1';
    const query = new URLSearchParams(registrationQuery({ ...params, page: undefined, limit: undefined }));
    const franchiseFilter = localStorage.getItem('crossFranchiseFilter');
    if (franchiseFilter) query.set('franchiseFilter', franchiseFilter);
    const headers: Record<string, string> = { Authorization: `Bearer ${localStorage.getItem('token')}` };
    const slug = getFranchiseSlug();
    if (slug) headers['X-Franchise-Slug'] = slug;
    const response = await fetch(`${baseUrl}/event-registrations/forms/${id}/registrations/export?${query.toString()}`, { headers });
    const type = response.headers.get('content-type') || '';
    if (!response.ok || !type.includes('spreadsheetml')) {
      let message = 'Could not export registrations';
      if (type.includes('json')) message = (await response.json().catch(() => null))?.message || message;
      throw new Error(message);
    }
    return response.blob();
  },
};

// Application Configuration API
/** The branding slots a franchise can fill: header mark, footer lockup, tab icon. */
export type LogoVariant = 'primary' | 'footer' | 'favicon';

export const config = {
  getPublic: () => apiClient.request('/config/public'),
  getAll: (category?: string) => apiClient.request(`/config${category ? `?category=${category}` : ''}`),
  getById: (id: string) => apiClient.request(`/config/${id}`),
  create: (data: any) => apiClient.request('/config', {
    method: 'POST',
    body: JSON.stringify(data)
  }),
  update: (id: string, value: any) => apiClient.request(`/config/${id}`, {
    method: 'PUT',
    body: JSON.stringify({ value })
  }),
  bulkUpdate: (configs: Array<{ id: string; value: any }>) => apiClient.request('/config/bulk/update', {
    method: 'PUT',
    body: JSON.stringify({ configs })
  }),
  delete: (id: string) => apiClient.request(`/config/${id}`, {
    method: 'DELETE'
  }),
  /**
   * Upload one of the franchise's branding marks. The file is stored against
   * the caller's own franchise record, so franchises never share a logo.
   */
  uploadLogo: (file: File, variant: LogoVariant = 'primary') => {
    const formData = new FormData();
    formData.append('logo', file);
    return apiClient.request(`/config/logo?variant=${variant}`, {
      method: 'POST',
      body: formData,
      headers: {} // Let browser set Content-Type for FormData
    });
  },
  /** Clear a branding mark so the franchise falls back to the default. */
  deleteLogo: (variant: LogoVariant = 'primary') =>
    apiClient.request(`/config/logo?variant=${variant}`, { method: 'DELETE' }),
  // Per-franchise integrations: DXing SMS + SMTP email
  getIntegrations: () => apiClient.request('/config/integrations'),
  updateIntegrations: (data: {
    smsConfig?: { dxingApiKey?: string; dxingApiSecret?: string; enabled?: boolean };
    emailConfig?: { smtpHost?: string; smtpPort?: number | string; smtpUser?: string; smtpPass?: string; enabled?: boolean };
  }) => apiClient.request('/config/integrations', { method: 'PUT', body: JSON.stringify(data) })
};

// ── Global Super Admin API ─────────────────────────────────────────────────
// All routes under /api/global/* — accessible only when user.isSuperAdmin = true
// Global routes skip tenantResolver on the backend, so franchise slug is ignored.

export const globalAdmin = {
  // Franchise CRUD
  listFranchises: () => apiClient.request('/global/franchises'),
  getFranchise: (id: string) => apiClient.request(`/global/franchises/${id}`),
  createFranchise: (data: { slug: string; displayName: string; orgKey?: string }) =>
    apiClient.request('/global/franchises', { method: 'POST', body: JSON.stringify(data) }),
  updateFranchise: (id: string, data: any) =>
    apiClient.request(`/global/franchises/${id}`, { method: 'PUT', body: JSON.stringify(data) }),
  deactivateFranchise: (id: string) =>
    apiClient.request(`/global/franchises/${id}`, { method: 'DELETE' }),
  getFranchiseStats: (id: string) => apiClient.request(`/global/franchises/${id}/stats`),

  // Franchise admin management
  listFranchiseAdmins: (franchiseId: string, params: { page?: number; limit?: number; search?: string } = {}) => {
    const query = new URLSearchParams();
    if (params.page) query.set('page', String(params.page));
    if (params.limit) query.set('limit', String(params.limit));
    if (params.search) query.set('search', params.search);
    const qs = query.toString();
    return apiClient.request(`/global/franchises/${franchiseId}/admins${qs ? `?${qs}` : ''}`);
  },
  createFranchiseAdmin: (franchiseId: string, data: { name: string; phone: string; email?: string; role?: string; isCommonAdmin?: boolean; districtId?: string; areaId?: string; unitId?: string; projectId?: string; confirmConvertBeneficiary?: boolean }) =>
    apiClient.request(`/global/franchises/${franchiseId}/admins`, { method: 'POST', body: JSON.stringify(data) }),
  updateFranchiseAdmin: (franchiseId: string, membershipId: string, data: { name?: string; phone?: string; email?: string; role?: string; districtId?: string; areaId?: string; unitId?: string; projectId?: string }) =>
    apiClient.request(`/global/franchises/${franchiseId}/admins/${membershipId}`, { method: 'PUT', body: JSON.stringify(data) }),
  deactivateFranchiseAdmin: (franchiseId: string, userId: string) =>
    apiClient.request(`/global/franchises/${franchiseId}/admins/${userId}`, { method: 'DELETE' }),

  // Branding — set any franchise's logos from the platform admin panel
  uploadFranchiseLogo: (franchiseId: string, file: File, variant: LogoVariant = 'primary') => {
    const formData = new FormData();
    formData.append('logo', file);
    return apiClient.request(`/global/franchises/${franchiseId}/logo?variant=${variant}`, {
      method: 'POST',
      body: formData,
      headers: {} // Let browser set Content-Type for FormData
    });
  },
  deleteFranchiseLogo: (franchiseId: string, variant: LogoVariant = 'primary') =>
    apiClient.request(`/global/franchises/${franchiseId}/logo?variant=${variant}`, { method: 'DELETE' }),

  // Domain management
  addDomain: (franchiseId: string, domain: string) =>
    apiClient.request(`/global/franchises/${franchiseId}/domains`, { method: 'POST', body: JSON.stringify({ domain }) }),
  removeDomain: (franchiseId: string, domain: string) =>
    apiClient.request(`/global/franchises/${franchiseId}/domains`, { method: 'DELETE', body: JSON.stringify({ domain }) }),

  // Global overview
  getGlobalStats: () => apiClient.request('/global/stats'),
};

// Speech-to-Text API
export const speech = {
  transcribe: (audio: string, options?: { encoding?: string; sampleRateHertz?: number; languageCode?: string; rawText?: string }) =>
    apiClient.request<{ text: string; rawText?: string; corrected?: boolean; confidence: number; languageCode: string }>('/speech/transcribe', {
      method: 'POST',
      body: JSON.stringify({
        audio,
        encoding: options?.encoding || 'WEBM_OPUS',
        sampleRateHertz: options?.sampleRateHertz || 48000,
        languageCode: options?.languageCode || 'ml-IN',
        rawText: options?.rawText
      })
    }),
  getSonioxToken: () =>
    apiClient.request<{ api_key: string; expires_at: string }>('/speech/soniox-token', {
      method: 'GET'
    })
};

// Export api as alias for apiClient for backward compatibility
export const api = masterDataApiClient;
export default masterDataApiClient;
