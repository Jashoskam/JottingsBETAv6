export type BlockType = 
  | 'banner'
  | 'heading' 
  | 'paragraph' 
  | 'code' 
  | 'latex' 
  | 'equationSolver'
  | 'callout' 
  | 'quote'
  | 'image' 
  | 'embed'
  | 'mindmap'
  | 'capsule'
  | 'table'
  | 'todo'
  | 'pagebreak'
  | 'diagram'
  | 'circuit'
  | 'cad3d'
  | 'audio'
  | 'pdfAnnotation'
  | 'spacedRepetition'
  | 'question'
  | 'interactive';

export interface QuestionAccordionItem {
  id: string;
  question: string;
  subtitle?: string;
  answer: string;
  moreDetails?: string;
  isExpanded?: boolean;
  showMore?: boolean;
}

export type CalloutType = 
  | 'info' 
  | 'warning' 
  | 'tip' 
  | 'note'
  | 'quote'
  | 'cite'
  | 'success'
  | 'danger'
  | 'example';

export type CodeLanguage = 'python' | 'cpp' | 'verilog' | 'rust' | 'cuda' | 'javascript' | 'c' | 'go' | 'text';

export type ExecutionStatus = 'idle' | 'running' | 'success' | 'failed' | 'timeout' | 'error';

export interface CompilerDiagnostic {
  file: string;
  line: number;
  column: number;
  severity: 'error' | 'warning' | 'note';
  message: string;
  code?: string;
}

export interface MemoryAllocationEvent {
  id: number;
  op: 'malloc' | 'calloc' | 'realloc' | 'free';
  address: string;
  prevAddress?: string;
  bytes: number;
  status: 'active' | 'freed' | 'reallocated' | 'leaked' | 'double_free' | 'invalid_free';
}

export interface MemoryProfileReport {
  totalAllocations: number;
  totalFrees: number;
  totalBytesAllocated: number;
  peakHeapBytes: number;
  leakedBytes: number;
  leakedBlockCount: number;
  doubleFreeCount: number;
  invalidFreeCount: number;
  maxRssKb?: number;
  userTimeSec?: string;
  sysTimeSec?: string;
  binarySections?: {
    text: number;
    data: number;
    bss: number;
    dec: number;
  };
  allocations: MemoryAllocationEvent[];
  asanEnabled?: boolean;
  asanReport?: string;
}

export interface ExecutionResult {
  stdout: string;
  stderr: string;
  status: ExecutionStatus;
  executionTime?: string;
  exitCode?: number;
  isCloud?: boolean;
  cloudLogs?: string;
  gpuType?: string;
  logs?: string[];
  error?: string;
  duration?: string;
  hasInputCalls?: boolean;
  ranWithEmptyStdin?: boolean;
  environment?: string;
  isTimeout?: boolean;
  commandLine?: string;
  diagnostics?: CompilerDiagnostic[];
  memoryReport?: MemoryProfileReport;
}

export interface MindMapNode {
  id: string;
  text: string;
  x?: number;
  y?: number;
  color?: string;
  bgColor?: string;
  borderColor?: string;
  shape?: 'pill' | 'rounded' | 'rectangle' | 'custom';
  borderThickness?: 'thin' | 'medium' | 'thick' | 'custom';
  cornerRadius?: 'S' | 'M' | 'L' | 'Rnd' | 'custom';
  fontFamily?: 'Inter' | 'JetBrains Mono' | 'Plus Jakarta Sans';
  fontSize?: 'small' | 'medium' | 'large';
  isBold?: boolean;
  textAlign?: 'left' | 'center' | 'right';
  hyperlink?: string;
  imageUrl?: string;
  nodeType?: 'standard' | 'claim' | 'reason' | 'objection' | 'cause' | 'effect' | 'role';
  collapsed?: boolean;
  connectorColor?: string;
  connectorStyle?: 'solid' | 'dashed';
  connectorPath?: 'bezier' | 'straight' | 'step';
  connectorWidth?: number;
  connectorText?: string;
  children?: MindMapNode[];
}

export interface CellStyle {
  bg?: string;
  color?: string;
  align?: 'left' | 'center' | 'right';
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strikethrough?: boolean;
  fontFamily?: string;
  fontSize?: string;
}

export interface CellSpan {
  rowspan?: number;
  colspan?: number;
  hidden?: boolean;
}

export interface TableDataStructure {
  headers: string[];
  rows: string[][];
  cellStyles?: Record<string, CellStyle>;
  cellSpans?: Record<string, CellSpan>;
  borderStyle?: 'grid' | 'horizontal' | 'outline' | 'none';
  borderWidth?: number;
  borderColor?: string;
  columnAlignments?: ('left' | 'center' | 'right')[];
  columnWidths?: number[];
  headerTheme?: 'cyan' | 'slate' | 'emerald' | 'indigo' | 'minimal';
  headerUppercase?: boolean;
  zebraStripes?: boolean;
  showRowNumbers?: boolean;
  showColumnLetters?: boolean;
  showHeaderRow?: boolean;
  caption?: string;
}

export interface BlockCraftStyle {
  textAlign?: 'left' | 'center' | 'right' | 'justify';
  selfAlign?: 'left' | 'center' | 'right';
  minHeightPx?: number;
  paddingX?: number;
  paddingY?: number;
  marginTopPx?: number;
  marginBottomPx?: number;
  borderRadiusPx?: number;
  borderStyle?: 'none' | 'solid' | 'dashed' | 'dotted' | 'double';
  borderWidthPx?: number;
  borderColor?: string;
  backgroundColor?: string;
  textColor?: string;
  fontFamily?: string;
  fontSizePx?: number;
  fontWeight?: 400 | 500 | 600 | 700 | 800;
  lineHeight?: number;
  letterSpacingEm?: number;
  shadow?: 'none' | 'sm' | 'md' | 'lg';
  opacity?: number;
}

export interface ContentBlock {
  id: string;
  type: BlockType;
  content?: string;
  checked?: boolean;
  todoChecked?: boolean;
  color?: string; // Color tag for block visual organization
  backgroundColor?: string; // Background color for individual ContentBlock
  fontSize?: string; // Font size e.g. '18px', '24px'
  fontFamily?: string;
  craftStyle?: BlockCraftStyle;
  styleMetadata?: {
    fontSize?: string;
    fontFamily?: string;
    textColor?: string;
    backgroundColor?: string;
    selectedRanges?: Array<{ start: number; end: number; fontSize: string }>;
  };
  headingLevel?: 1 | 2 | 3;
  language?: CodeLanguage;
  isCollapsed?: boolean;
  calloutType?: CalloutType;
  imageUrl?: string;
  caption?: string;
  quoteAuthor?: string;
  quoteStyle?: 'bordered' | 'card' | 'editorial';
  executionResult?: ExecutionResult;
  output?: string;
  imageWrap?: 'none' | 'left' | 'right' | 'center';
  imageWidth?: number;
  sourceUrl?: string;
  sourceTitle?: string;
  aiSummary?: string;
  aiExplanation?: string;
  bannerTitle?: string;
  useCustomSummary?: boolean;
  customSummary?: string;
  bannerBorderStyle?: 'solid' | 'dashed' | 'dotted' | 'double' | 'none';
  bannerBorderColor?: string;
  bannerBorderWidth?: string;
  bannerBgOverlay?: string;
  bannerTextColor?: string;
  bannerBadgeText?: string;
  bannerHeight?: 'compact' | 'standard' | 'tall';
  bannerRadius?: 'none' | 'lg' | 'xl' | '2xl' | '3xl' | 'full';
  mindmapData?: MindMapNode;
  capsuleName?: string;
  capsuleUrl?: string;
  capsulePlatform?: 'colab' | 'jupyter' | 'github' | 'huggingface' | 'kaggle' | 'custom';
  capsuleNotes?: string;
  capsuleProgress?: number;
  capsuleProgressLabel?: string;
  capsuleButtonText?: string;
  capsuleShowProgress?: boolean;
  tableData?: TableDataStructure;
  blockWidthPx?: number;
  blockLeftMarginPx?: number;
  blockRightMarginPx?: number;
  blockHeightPx?: number;
  lockAspectRatio?: boolean;
  aspectRatio?: number;
  layoutRowId?: string;
  equationLatex?: string;
  equationSolution?: string;
  equationSteps?: Array<{ stepNumber: number; title: string; latex: string; explanation: string }>;
  equationSolving?: boolean;
  crossRefBlockId?: string;
  crossRefLabel?: string;
  diagramCode?: string;
  diagramType?: 'mermaid' | 'freehand';
  freehandData?: string; // SVG path or JSON stroke data
  circuitData?: {
    gates: Array<{ id: string; type: 'INPUT' | 'AND' | 'OR' | 'NOT' | 'XOR' | 'NAND' | 'OUTPUT'; label?: string; state?: boolean; x: number; y: number }>;
    connections: Array<{ id: string; fromId: string; toId: string; fromPin?: string; toPin?: string }>;
  };
  cadModelData?: {
    modelType?: 'procedural' | 'stl' | 'gltf';
    geometryType?: 'gear' | 'bracket' | 'turbine' | 'cube' | 'cylinder' | 'sphere';
    customUrl?: string;
    color?: string;
    wireframe?: boolean;
    autoRotate?: boolean;
    rotateSpeed?: number;
    showGrid?: boolean;
  };
  questionItems?: QuestionAccordionItem[];
  interactiveTitle?: string;
  interactiveHtml?: string;
  interactiveCss?: string;
  interactiveJs?: string;
  interactiveMode?: 'code' | 'preview';
  audioData?: {
    transcript: string;
    summary?: string;
    actionItems?: string[];
    durationSec?: number;
    language?: string;
    recordedAt?: string;
    insertedCount?: number;
  };
  pdfAnnotationData?: {
    pdfAttachmentId?: string;
    pdfUrl?: string;
    pdfTitle?: string;
    pageNumber?: number;
    selectedText?: string;
    note?: string;
    highlightColor?: 'amber' | 'emerald' | 'sky' | 'rose' | 'purple';
    createdAt?: string;
  };
  spacedRepetitionData?: {
    deckTitle?: string;
    targetIntervalDays?: number;
  };
}

export interface Attachment {
  id: string;
  name: string;
  type: 'ipynb' | 'pdf' | 'weblink' | 'image';
  size?: string;
  url?: string;
  storagePath?: string;
  publicUrl?: string;
  mimeType?: string;
  sizeBytes?: number;
  extractedBlocks?: Partial<ContentBlock>[];
  addedAt: string;
  uploadedAt?: string;
}

export interface QuickLink {
  id: string;
  name: string;
  category: 'Circuit' | 'Hardware' | '3D / CAD' | 'HDL' | 'Web' | 'Video Lecture';
  url: string;
  iconName: string;
  description: string;
  subtitle?: string;
  videoStatus?: 'active' | 'removed';
  duration?: string;
  snapshotCapable: boolean;
}

export interface PdfAnnotation {
  id: string;
  pdfUrl?: string;
  pdfTitle?: string;
  pageNumber: number;
  selectedText: string;
  comment?: string;
  color?: string;
  createdAt: string;
  extractedBlockId?: string;
  backlinkUrl?: string;
}

export interface CommentReply {
  id: string;
  author: string;
  content: string;
  createdAt: string;
  avatarColor?: string;
}

export interface NoteComment {
  id: string;
  content: string;
  createdAt: string;
  tag?: string;
  author?: string;
  avatarColor?: string;
  blockId?: string;
  blockType?: string;
  selectedText?: string;
  isResolved?: boolean;
  replies?: CommentReply[];
  docId?: string;
}

export interface DocumentVersionSnapshot {
  id: string;
  timestamp: string;
  label?: string;
  author?: string;
  blocksCount: number;
  blocks: ContentBlock[];
}

export interface WorkspaceCourseModule {
  id: string;
  title: string;
  description: string;
  associatedDocIds: string[];
  topics: string[];
  estimatedMinutes: number;
  completed?: boolean;
}

export interface WorkspaceCourse {
  title: string;
  overview: string;
  targetAudience: string;
  totalDuration: string;
  modules: WorkspaceCourseModule[];
  unifiedFlashcards: Array<{
    id: string;
    question: string;
    answer: string;
    sourceDocTitle: string;
    difficulty: 'Easy' | 'Medium' | 'Hard';
  }>;
  unifiedQuiz: Array<{
    id: string;
    question: string;
    options: string[];
    answerIndex: number;
    explanation: string;
    sourceDocTitle: string;
  }>;
}

export interface ThoughtDetail {
  initialAction?: string;
  filesExploredCount?: number;
  analyzedTag?: string;
  subThoughtDuration?: string;
  subThoughtTitle?: string;
  subThoughtBody?: string;
  finalAction?: string;
}

export interface AssistantActionLog {
  id: string;
  timestamp: string;
  actionType: 'block_insert' | 'block_update' | 'block_delete' | 'title_update' | 'tag_update' | 'workspace_update' | 'tool_call' | 'doc_create' | 'ai_generation';
  description: string;
  reasoning: string;
  targetDocId?: string;
  targetDocTitle?: string;
  details?: Record<string, any>;
  status?: 'success' | 'pending' | 'failed';
  reverted?: boolean;
  revertedAt?: string;
  previousState?: {
    title?: string;
    blocks?: ContentBlock[];
    blockId?: string;
  };
}

export interface ModelComparisonResult {
  modelId: string;
  modelName: string;
  badge: string;
  text: string;
  thoughtDetail?: ThoughtDetail;
  workedDuration?: string;
  actions?: Array<{
    type: string;
    label: string;
    payload: Record<string, string>;
  }>;
}

export interface ChatMessage {
  id: string;
  sender: 'user' | 'ai';
  text: string;
  timestamp: string;
  modelUsed?: string;
  contextUsed?: boolean;
  workedDuration?: string;
  thoughtDetail?: ThoughtDetail;
  comparisonResults?: ModelComparisonResult[];
  adoptedModelIndex?: number;
  isReActAgent?: boolean;
  reactSteps?: Array<{
    stepNumber: number;
    thought: string;
    toolCall?: {
      toolName: string;
      args: Record<string, any>;
      label: string;
    };
    observation?: string;
    finalAnswer?: string;
  }>;
}

export interface WorkspaceNotepad {
  id: string;
  x: number;
  y: number;
  width?: number;
  height?: number;
  content: string;
  collapsed: boolean;
  locked?: boolean;
  anchorBlockId?: string;
  anchorOffsetX?: number;
  anchorOffsetY?: number;
  zIndex?: number;
  createdAt: string;
  updatedAt: string;
}

export interface Workspace {
  id: string;
  name: string;
  description: string;
  icon?: string;
  color?: string;
  documentIds: string[];
  contextDocIds?: string[];
  createdAt: string;
  updatedAt: string;
  course?: WorkspaceCourse;
  chatMessages?: ChatMessage[];
  notepads?: WorkspaceNotepad[];
}

export type PropertyType = 'tags' | 'text' | 'number' | 'checkbox' | 'date' | 'list';

export interface DocumentProperty {
  id: string;
  key: string;
  type: PropertyType;
  value: any;
}

export type PageSizePresetId =
  | 'standard'
  | 'a4'
  | 'letter'
  | 'a5'
  | 'a3'
  | 'legal'
  | 'slide16x9'
  | 'wide'
  | 'full'
  | 'custom';

export interface DocumentHeaderConfig {
  placement: 'top' | 'below-cover' | 'inline-minimal' | 'hidden';
  align: 'left' | 'center' | 'right';
  fontFamily: string;
  fontSizePx: number;
  fontWeight: 500 | 600 | 700 | 800 | 900;
  minHeightPx: number;
  paddingX: number;
  paddingY: number;
  surface: 'card' | 'transparent' | 'glass' | 'accent-bar' | 'custom';
  customBgColor?: string;
  customTextColor?: string;
  borderRadiusPx: number;
  showBorder: boolean;
  showExportPdf: boolean;
  showAddCover: boolean;
  showWordCount: boolean;
  showAuthorDate: boolean;
  showQuickReadToggle: boolean;
  showPropertiesBar: boolean;
}

export interface DocumentCanvasStyleConfig {
  blockGapPx: number;
  pagePaddingY: number;
  pageRadiusPx: number;
  showPageBorder: boolean;
  paperShadow: 'none' | 'soft' | 'elevated';
  showFloatingSidebarPills: boolean;
  customPaperBg?: string;
}

export interface DocumentPageLayout {
  pageWidthMode: 'standard' | 'wide' | 'full' | 'custom';
  customWidthPx: number;
  leftMarginPx: number;
  rightMarginPx: number;
  pagePreset?: PageSizePresetId;
  pageScale?: number;
  headerConfig?: Partial<DocumentHeaderConfig>;
  canvasStyle?: Partial<DocumentCanvasStyleConfig>;
}

export interface JotDocument {
  id: string;
  title: string;
  author: string;
  createdAt: string;
  updatedAt: string;
  tags: string[];
  properties?: DocumentProperty[];
  blocks: ContentBlock[];
  pageLayout?: DocumentPageLayout;
  workspaceId?: string;
  versionHistory?: DocumentVersionSnapshot[];
  type?: string;
  notepads?: WorkspaceNotepad[];
  isPublic?: boolean;
  shareSlug?: string;
  shareScope?: 'file' | 'tree';
  shareExpiresAt?: string;
  fileShareExpiresAt?: string;
  treeShareSlug?: string;
  treeShareExpiresAt?: string;
  treeRootDocId?: string;
  treeContextOrder?: number;
  updatedBy?: string;
  revision?: number;
  isDeleted?: boolean;
  deletedAt?: string;
  deletedFromWorkspaceId?: string;
}

export interface CollaboratorPresence {
  clientId: string;
  userId: string;
  name: string;
  email?: string;
  color: string;
  activeDocId?: string;
  activeBlockId?: string;
  lastActiveAt: number;
}

export type PlanTier = 'free' | 'pro' | 'team' | 'developer';

export interface SubscriptionPlan {
  id: PlanTier;
  name: string;
  price: string;
  description: string;
  badge?: string;
  features: string[];
  limitations?: string[];
  popular?: boolean;
}

export interface UnisonUser {
  id: string;
  email?: string;
  name?: string;
  unisonId: string;
  avatarUrl?: string;
  joinedDate?: string;
  connectedApps?: string[];
  ssoSessionStatus?: 'active' | 'synced' | 'expired';
}

export interface UnisonApp {
  id: string;
  name: string;
  category: string;
  description: string;
  icon?: string;
  status: 'connected' | 'available' | 'launchable';
  url?: string;
}

export interface Flashcard {
  id: string;
  front?: string;
  back?: string;
  category?: 'concept' | 'formula' | 'definition' | 'code' | string;
  sourceBlockId?: string;
  sourceDocTitle?: string;
  repetitions?: number;
  interval?: number; // in days
  easeFactor?: number; // starts at 2.5
  dueDate?: string; // ISO date string YYYY-MM-DD
  lastReviewedAt?: string;
  masteryScore?: number; // 0-100%
  question?: string;
  answer?: string;
  topic?: string;
  difficulty?: 'Easy' | 'Medium' | 'Hard' | string;
}

export interface SpacedRepetitionDeck {
  id: string;
  title: string;
  documentId?: string;
  cards: Flashcard[];
  totalReviews: number;
  streakDays: number;
}

export type CmsCollection = 'blog' | 'research' | 'case-study' | 'changelog';
export type CmsEntryStatus = 'draft' | 'published' | 'archived';
export type CmsApiScope = 'content:read' | 'blog:read' | 'research:read';

export interface CmsTocItem {
  id: string;
  level: 1 | 2 | 3;
  text: string;
}

export interface CmsEntry {
  id: string;
  documentId: string;
  workspaceId?: string;
  slug: string;
  title: string;
  subtitle?: string;
  excerpt: string;
  collection: CmsCollection;
  status: CmsEntryStatus;
  featured: boolean;
  coverImage?: string;
  authorName: string;
  authorRole?: string;
  tags: string[];
  seoTitle?: string;
  seoDescription?: string;
  canonicalUrl?: string;
  wordCount: number;
  readingTimeMinutes: number;
  toc: CmsTocItem[];
  markdown: string;
  blocks: ContentBlock[];
  publishedAt?: string | null;
  sourceUpdatedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CmsApiKey {
  id: string;
  name: string;
  keyPrefix: string;
  lastFour: string;
  scopes: CmsApiScope[];
  allowedOrigins: string[];
  requestCount: number;
  lastUsedAt?: string | null;
  createdAt: string;
  revokedAt?: string | null;
  isActive: boolean;
}

export interface CmsApiRequestLog {
  id: string;
  timestamp: string;
  method: string;
  path: string;
  status: number;
  latencyMs: number;
  keyId?: string;
  keyName?: string;
  origin?: string;
}

export interface CmsOverviewResponse {
  entries: CmsEntry[];
  apiKeys: CmsApiKey[];
  recentRequests: CmsApiRequestLog[];
  stats: {
    totalEntries: number;
    publishedEntries: number;
    draftEntries: number;
    blogCount: number;
    researchCount: number;
    caseStudyCount: number;
    changelogCount: number;
    activeApiKeys: number;
    totalApiRequests: number;
  };
  apiBaseUrl: string;
}

export interface PublicApiCatalogKey {
  id: string;
  name: string;
  maskedKey: string;
  scopes: CmsApiScope[];
  createdAt: string;
  isActive: boolean;
  requestCount: number;
}

export interface PublicApiCatalogPost {
  id: string;
  slug: string;
  title: string;
  collection: CmsCollection;
  excerpt: string;
  tags: string[];
  readingTimeMinutes: number;
  publishedAt: string | null;
  authorName: string;
}

export interface PublicApiRealtimeEvent {
  type:
    | 'snapshot'
    | 'apikey:created'
    | 'apikey:revoked'
    | 'cms:published'
    | 'cms:updated'
    | 'cms:deleted'
    | 'api:request';
  label: string;
  timestamp: string;
}

export interface PublicApiCatalogSnapshot {
  apiVersion: string;
  status: 'operational';
  rateLimitPerMinute: number;
  publishedCount: number;
  collectionCounts: {
    blog: number;
    research: number;
    'case-study': number;
    changelog: number;
  };
  activeApiKeysCount: number;
  totalApiRequests: number;
  latestKeys: PublicApiCatalogKey[];
  latestPosts: PublicApiCatalogPost[];
  lastEvent: PublicApiRealtimeEvent;
}


