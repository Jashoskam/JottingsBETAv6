import { COMPANY_DETAILS } from '../lib/companyInfo';

export type LegalDocumentId =
  | 'privacy-policy'
  | 'terms-conditions'
  | 'gdpr-compliance'
  | 'cookie-consent'
  | 'legal-basis'
  | 'marketing-consent'
  | 'data-deletion'
  | 'data-retention'
  | 'data-processing-agreements'
  | 'third-party-disclosure'
  | 'data-security'
  | 'data-breach-procedure'
  | 'intellectual-property'
  | 'open-source-licences'
  | 'payments-subscriptions';

export type LegalGroupKey = 'Core Policies' | 'Rights & Governance' | 'Security, IP & Billing';

export interface LegalSectionItem {
  id: string;
  heading: string;
  paragraphs: string[];
  bullets?: string[];
  table?: {
    headers: string[];
    rows: string[][];
  };
}

export interface LegalDocumentDefinition {
  id: LegalDocumentId;
  code: string;
  title: string;
  group: LegalGroupKey;
  effectiveDate: string;
  version: string;
  summary: string;
  interactiveWidget?:
    | 'consent-ledger'
    | 'cookie-manager'
    | 'marketing-opt-in'
    | 'gdpr-rights'
    | 'dpa-execution'
    | 'erasure-workflow';
  sections: LegalSectionItem[];
}

export const UNISON_LEGAL_DOCUMENTS: LegalDocumentDefinition[] = [
  {
    id: 'privacy-policy',
    code: '01',
    title: 'Privacy Policy',
    group: 'Core Policies',
    effectiveDate: '1 January 2026',
    version: '2026.1',
    summary:
      'Governs how UNISON collects, processes, stores, isolates, and safeguards Personal Data across the JottingLabs software platform and cloud workspaces.',
    interactiveWidget: 'consent-ledger',
    sections: [
      {
        id: 'pp-scope',
        heading: '1.1 Scope, Controller Identity, and Application',
        paragraphs: [
          `This Privacy Policy sets forth the binding data governance commitments of ${COMPANY_DETAILS.parentCompany} ("UNISON", "Company", "Controller", "we", or "us"), Corporate Identification Number ${COMPANY_DETAILS.cin}, GSTIN ${COMPANY_DETAILS.gstin}, with registered offices at ${COMPANY_DETAILS.registeredAddress}, concerning all individuals ("User", "Data Subject", or "you") who access or utilize JottingLabs web applications, workspaces, Markdown vaults, code-execution sandboxes, and authentication portals operated by UNISON.`,
          `UNISON acts as an independent Data Controller with respect to account registration credentials, subscription billing metadata, consent audit records, and platform security telemetry. Privacy inquiries and Data Subject Requests may be directed to ${COMPANY_DETAILS.privacyEmail} or ${COMPANY_DETAILS.supportPhone}. Where an enterprise organization provisions a multi-tenant workspace, UNISON acts as a Data Processor on behalf of that Customer Controller pursuant to Section 09 (Data Processing Agreements).`,
        ],
      },
      {
        id: 'pp-collection',
        heading: '1.2 Categories of Personal Data Processed',
        paragraphs: [
          'UNISON adheres strictly to data minimization principles and restricts collection exclusively to categories strictly necessary for service delivery, security enforcement, and statutory compliance:',
        ],
        bullets: [
          'Identity and Authentication Data: Full name, primary electronic mail address, unique Supabase user identifier (UUID), OAuth provider subject token (where Google sign-in is elected), and optional avatar URI.',
          'Workspace and Content Data: User-authored Markdown notebooks, knowledge graphs, MindMaps, code execution blocks, workspace file trees, comments, and document revision histories.',
          'Consent and Legal Audit Data: Timestamps of acceptance for UNISON Terms & Conditions and Privacy Policy, granular Cookie Consent choices, explicit Marketing Consent opt-in status, and Data Processing Agreement execution timestamps.',
          'Technical and Telemetry Data: Monthly document quota counters, rate-limit enforcement logs, error diagnostics, and TLS transport metadata.',
        ],
      },
      {
        id: 'pp-restrictions',
        heading: '1.3 Strict Prohibition on Sale or Model Training',
        paragraphs: [
          'UNISON does not sell, lease, broker, or commercially monetize Personal Data or User Content to third-party data brokers, advertising exchanges, or profiling networks.',
          'Private workspace documents, notes, mathematical derivations, and source files stored in UNISON databases are never harvested or utilized to train public or commercial third-party foundation artificial intelligence models.',
        ],
      },
      {
        id: 'pp-rights',
        heading: '1.4 Data Subject Rights & Verification',
        paragraphs: [
          'Every authenticated user may directly inspect recorded legal consents, export a machine-readable JSON copy of all Personal Data under Article 20 GDPR, withdraw marketing permissions instantaneously, or initiate irrevocable account erasure under Article 17 GDPR using the verified tools embedded within UNISON Workspace Settings and this Legal Portal.',
        ],
      },
    ],
  },
  {
    id: 'terms-conditions',
    code: '02',
    title: 'Terms & Conditions',
    group: 'Core Policies',
    effectiveDate: '1 January 2026',
    version: '2026.1',
    summary:
      'Sets forth the binding contractual terms governing access to UNISON software services, user obligations, workspace permissions, and limitations of liability.',
    interactiveWidget: 'consent-ledger',
    sections: [
      {
        id: 'tc-acceptance',
        heading: '2.1 Formation of Binding Agreement',
        paragraphs: [
          'By registering an account, authenticating through email or OAuth, or accessing any workspace provided by UNISON, you affirm that you possess legal capacity to enter into a binding contract and unconditionally accept these Terms & Conditions ("Terms") in full.',
          'Electronic acceptance recorded through the UNISON authentication interface constitutes an enforceable electronic signature accompanied by an immutable timestamp in your UNISON legal verification ledger.',
        ],
      },
      {
        id: 'tc-license',
        heading: '2.2 Grant of Service Licence & Workspace Roles',
        paragraphs: [
          'Subject to continuous compliance with these Terms and timely settlement of applicable Subscription Fees, UNISON grants you a limited, non-exclusive, non-transferable, revocable licence to access JottingLabs workspaces for personal, educational, research, or internal business purposes.',
          'Workspace Owners who invite collaborators under the Team plan are solely responsible for assigning appropriate Role-Based Access Control (RBAC) designations (Admin, Editor, or Viewer) and ensuring all invited participants comply with these Terms.',
        ],
      },
      {
        id: 'tc-acceptable-use',
        heading: '2.3 Acceptable Use & Execution Sandbox Restrictions',
        paragraphs: [
          'Users shall not misuse UNISON cloud infrastructure, PostgreSQL Row-Level Security boundaries, or server-side execution sandboxes. Specifically prohibited conduct includes:',
        ],
        bullets: [
          'Attempting unauthorized penetration testing, privilege escalation, or cross-tenant data probing against Supabase tables or storage buckets.',
          'Executing cryptocurrency mining, denial-of-service payloads, network scanners, or malicious binaries within Python, C, C++, Rust, or Verilog code runners.',
          'Uploading unlawful, defamatory, infringing, or malware-bearing artifacts to public reading links or shared Team workspaces.',
        ],
      },
      {
        id: 'tc-liability',
        heading: '2.4 Warranty Disclaimers, Indemnification & Governing Law',
        paragraphs: [
          `To the maximum extent permitted by applicable law, the Service is provided on an "AS IS" and "AS AVAILABLE" basis without implied warranties of merchantability, fitness for a particular purpose, or non-infringement. ${COMPANY_DETAILS.parentCompany} (${COMPANY_DETAILS.cin}) aggregate contractual liability arising out of or relating to the Service in any twelve-month period shall not exceed the total Subscription Fees actually remitted by you to UNISON during the twelve (12) months preceding the claim. These Terms are governed by the laws of India with exclusive jurisdiction in Bengaluru, Karnataka, without prejudice to mandatory consumer protections applicable in your jurisdiction.`,
        ],
      },
    ],
  },
  {
    id: 'gdpr-compliance',
    code: '03',
    title: 'GDPR Compliance',
    group: 'Core Policies',
    effectiveDate: '1 January 2026',
    version: '2026.1',
    summary:
      'Details UNISON adherence to Regulation (EU) 2016/679 (General Data Protection Regulation) and UK GDPR rights, transfers, and safeguards.',
    interactiveWidget: 'gdpr-rights',
    sections: [
      {
        id: 'gdpr-principles',
        heading: '3.1 Alignment with GDPR Article 5 Principles',
        paragraphs: [
          'UNISON engineers privacy-by-design and privacy-by-default directly into the multi-tenant database schema in compliance with Article 25 GDPR. Every database query executes under strict PostgreSQL Row-Level Security (RLS) bound to authenticated user identifiers (`auth.uid()`), guaranteeing cryptographic and logical tenant isolation.',
        ],
        bullets: [
          'Lawfulness, Fairness, and Transparency: All processing activities map explicitly to documented legal bases under Article 6(1).',
          'Purpose Limitation & Data Minimization: Account data is never repurposed for undisclosed secondary profiling.',
          'Accuracy & Storage Limitation: Profile records are user-editable in real time and governed by fixed retention schedules.',
        ],
      },
      {
        id: 'gdpr-subject-rights',
        heading: '3.2 Operationalized Data Subject Rights (Articles 15-22)',
        paragraphs: [
          'UNISON provides automated technical mechanisms enabling Data Subjects to exercise statutory rights without undue delay and within the mandatory thirty (30) day statutory window:',
        ],
        table: {
          headers: ['GDPR Provision', 'Statutory Right', 'UNISON Technical Implementation'],
          rows: [
            ['Article 15', 'Right of Access', 'Instant SAR inspection via Workspace Profile and JSON Data Export endpoint'],
            ['Article 16', 'Right to Rectification', 'Direct editing of display name, avatar, and workspace records in Profile Settings'],
            ['Article 17', 'Right to Erasure', 'Verified self-service cascading deletion across all Supabase tables and Auth'],
            ['Article 18', 'Restriction of Processing', 'Withdrawal of diagnostics or marketing consent; workspace read-only controls'],
            ['Article 20', 'Data Portability', 'Open Markdown, CSV, JSON usage reports, and full JSON archive downloads'],
            ['Article 21', 'Right to Object', 'Immediate single-click opt-out from non-essential processing and marketing'],
          ],
        },
      },
      {
        id: 'gdpr-transfers',
        heading: '3.3 Cross-Border Data Transfers',
        paragraphs: [
          'Where Personal Data originates in the European Economic Area (EEA), the United Kingdom, or Switzerland and is processed on infrastructure outside those jurisdictions, UNISON relies upon European Commission Standard Contractual Clauses (SCCs) complemented by supplementary TLS 1.3 transport encryption and AES-256 storage encryption.',
        ],
      },
    ],
  },
  {
    id: 'cookie-consent',
    code: '04',
    title: 'Cookie Consent',
    group: 'Core Policies',
    effectiveDate: '1 January 2026',
    version: '2026.1',
    summary:
      'Specifies every cookie and local browser storage key utilized by UNISON, their legal classification under ePrivacy directives, and user preference controls.',
    interactiveWidget: 'cookie-manager',
    sections: [
      {
        id: 'cc-classification',
        heading: '4.1 Essential vs. Non-Essential Storage Technologies',
        paragraphs: [
          'UNISON strictly limits browser cookies and `localStorage` entries. Non-essential analytics and performance diagnostics remain completely disabled until you explicitly select "Yes, Accept All" or toggle Analytics ON inside Site Settings. Clicking "No, Reject Optional" prevents analytics scripts and optional measurement cookies from loading.',
        ],
        table: {
          headers: ['Storage Key / Cookie', 'Category', 'Purpose & Duration', 'Consent Requirement'],
          rows: [
            ['sb-*-auth-token', 'Strictly Necessary', 'Maintains authenticated Supabase session integrity (Session / Refresh)', 'Exempt (Essential Service)'],
            ['unison_site_settings_v1', 'Preferences', 'Records user cookie choices, theme contrast, and reduced-motion flag (Persistent)', 'User Preference / Essential Choice Log'],
            ['unison_pending_legal_consent_v1', 'Strictly Necessary', 'Temporarily bridges pre-OAuth legal verification across login redirects (Transient)', 'Exempt (Legal Verification)'],
            ['unison_diagnostics_metrics / _ga*', 'Analytics (Optional)', 'Captures anonymized page visits and latency metrics without reading private notes (Session / 13 months)', 'Waits for Explicit Yes (Opt-In Only)'],
          ],
        },
      },
      {
        id: 'cc-withdrawal',
        heading: '4.2 Modification & Withdrawal of Cookie Consent',
        paragraphs: [
          'Consent to optional categories may be modified or withdrawn at any time with prospective effect via the interactive Cookie Consent control panel below or within Workspace Profile Settings. Withdrawal of non-essential cookies shall never degrade core workspace access.',
        ],
      },
    ],
  },
  {
    id: 'legal-basis',
    code: '05',
    title: 'Legal Basis',
    group: 'Core Policies',
    effectiveDate: '1 January 2026',
    version: '2026.1',
    summary:
      'Establishes the exact lawful basis under GDPR Article 6(1) for every category of Personal Data processed by UNISON.',
    sections: [
      {
        id: 'lb-matrix',
        heading: '5.1 Article 6 Lawful Basis Schedule',
        paragraphs: [
          'UNISON strictly prohibits processing Personal Data without an identifiable, pre-documented statutory basis. The following schedule governs all UNISON platform operations:',
        ],
        table: {
          headers: ['Processing Activity', 'Data Categories', 'Article 6(1) Legal Basis'],
          rows: [
            ['Account Creation, Authentication & Multi-Tenant Workspace Delivery', 'Email, UUID, Display Name, Notebooks, Workspaces', 'Art. 6(1)(b) Performance of a Contract'],
            ['Subscription Billing, Plan Enforcement & Usage Metering', 'Plan Tier, Monthly Item Count, Invoice Status', 'Art. 6(1)(b) Contract & Art. 6(1)(c) Legal Obligation'],
            ['Consent Logging, GDPR SAR Exports & Erasure Compliance', 'Verification Timestamps, Audit Logs, Email Confirmation', 'Art. 6(1)(c) Compliance with Legal Obligation'],
            ['Rate Limiting, RLS Security Monitoring & Abuse Prevention', 'Auth Token Integrity, Endpoint Rate Counts', 'Art. 6(1)(f) Legitimate Interest (Platform Security)'],
            ['Optional Performance Diagnostics & Product Marketing Emails', 'Aggregated Telemetry, Marketing Opt-In Status', 'Art. 6(1)(a) Explicit Prior Consent'],
          ],
        },
      },
      {
        id: 'lb-legitimate-interest',
        heading: '5.2 Legitimate Interest Balancing Standard',
        paragraphs: [
          'Where UNISON relies upon Article 6(1)(f) for security rate-limiting or crash prevention, UNISON conducts documented Legitimate Interest Assessments confirming that security safeguards are strictly proportionate and never override User privacy rights or inspect private Markdown contents.',
        ],
      },
    ],
  },
  {
    id: 'marketing-consent',
    code: '06',
    title: 'Marketing Consent',
    group: 'Rights & Governance',
    effectiveDate: '1 January 2026',
    version: '2026.1',
    summary:
      'Governs explicit opt-in permission, non-bundling guarantees, and immediate withdrawal rights for UNISON promotional communications.',
    interactiveWidget: 'marketing-opt-in',
    sections: [
      {
        id: 'mc-optin',
        heading: '6.1 Unbundled Explicit Opt-In Standard',
        paragraphs: [
          'In strict accordance with GDPR Article 7(4) and ePrivacy directives, UNISON never pre-checks marketing checkboxes and never conditions access to Free, Pro, or Team workspaces upon granting Marketing Consent.',
          'Marketing communications—such as product release digests, feature announcements, or educational curriculum templates—are dispatched solely to users who have affirmatively toggled Marketing Consent to ON.',
        ],
      },
      {
        id: 'mc-transactional',
        heading: '6.2 Distinction from Mandatory Transactional Notices',
        paragraphs: [
          'Opting out of Marketing Consent does not suppress strictly necessary service or statutory notices, including email verification links, password recovery tokens, billing receipts, workspace member invitations initiated by you, or statutory security breach notifications under Article 34 GDPR.',
        ],
      },
      {
        id: 'mc-revocation',
        heading: '6.3 Instant Withdrawal Mechanism',
        paragraphs: [
          'Every user may toggle Marketing Consent on or off instantaneously via the control panel below or within Workspace Profile Settings. Withdrawal is logged in `legal_consent_logs` with an exact UTC timestamp and takes immediate effect.',
        ],
      },
    ],
  },
  {
    id: 'data-deletion',
    code: '07',
    title: 'Data Deletion',
    group: 'Rights & Governance',
    effectiveDate: '1 January 2026',
    version: '2026.1',
    summary:
      'Defines user-initiated document deletion, right-to-erasure workflows, cascading PostgreSQL teardown, and verification safeguards.',
    interactiveWidget: 'erasure-workflow',
    sections: [
      {
        id: 'dd-scope',
        heading: '7.1 Cascading Multi-Table Erasure Guarantee',
        paragraphs: [
          'Pursuant to GDPR Article 17 (Right to Erasure), authenticated UNISON account holders may trigger complete permanent deletion of their account and all associated tenant records.',
          'Upon verification of both the registered email address and explicit typed confirmation ("DELETE MY ACCOUNT"), UNISON executes an immediate cascading purge across the following PostgreSQL tables:',
        ],
        bullets: [
          'Identity & Organizations: `profiles`, `unison_users`, `organizations`, and `auth.users` authentication credential.',
          'Knowledge Assets: `workspaces`, `jottings` documents, `workspace_files`, `document_versions`, `mindmaps`, and `document_comments`.',
          'Operational & Governance Records: `workspace_members`, `usage_events`, `user_app_state`, and `legal_consent_logs`.',
        ],
      },
      {
        id: 'dd-exceptions',
        heading: '7.2 Irreversibility & Statutory Accounting Exceptions',
        paragraphs: [
          'Account erasure is permanent and cannot be undone once executed. Users are advised to download a portable archive via Section 03 (GDPR Subject Access Export) prior to initiating deletion. Minimal anonymized financial ledger totals required strictly by statutory tax law may be retained in segregated accounting archives disconnected from workspace content.',
        ],
      },
    ],
  },
  {
    id: 'data-retention',
    code: '08',
    title: 'Data Retention',
    group: 'Rights & Governance',
    effectiveDate: '1 January 2026',
    version: '2026.1',
    summary:
      'Establishes maximum retention periods across active workspaces, audit logs, security rate limits, and purged accounts.',
    sections: [
      {
        id: 'dr-schedule',
        heading: '8.1 UNISON Retention Schedule',
        paragraphs: [
          'UNISON retains Personal Data only for as long as necessary to fulfil the contractual, security, or statutory purposes for which it was collected:',
        ],
        table: {
          headers: ['Data Category', 'Active Account Retention', 'Post-Deletion / Expiry Disposition'],
          rows: [
            ['Notebooks, MindMaps, Files & Version History', 'Duration of active account', 'Purged immediately on verified deletion request'],
            ['Supabase Auth & Session Refresh Tokens', 'Active until sign-out or revocation', 'Revoked and cleared immediately upon deletion'],
            ['Monthly Usage Telemetry (`usage_events`)', '12 rolling months for usage reporting', 'Cascaded deletion on account termination'],
            ['Legal Consent Audit Logs (`legal_consent_logs`)', 'Duration of account + active contract', 'Cascaded deletion or anonymized proof if legally disputed'],
            ['API Rate-Limit IP Counters (In-Memory)', '60-second sliding window', 'Evicted automatically from server volatile memory'],
            ['Statutory Billing & Tax Records', '7 years (applicable fiscal statute)', 'Retained in segregated non-workspace financial records'],
          ],
        },
      },
    ],
  },
  {
    id: 'data-processing-agreements',
    code: '09',
    title: 'Data Processing Agreements',
    group: 'Rights & Governance',
    effectiveDate: '1 January 2026',
    version: '2026.1',
    summary:
      'Provides the formal UNISON Data Processing Addendum (DPA) under GDPR Article 28 for organizations operating multi-tenant Team workspaces.',
    interactiveWidget: 'dpa-execution',
    sections: [
      {
        id: 'dpa-roles',
        heading: '9.1 Controller and Processor Designation',
        paragraphs: [
          'When a business, educational institution, or research team deploys a UNISON Team workspace, the Customer organization acts as the Data Controller and UNISON acts strictly as a Data Processor in accordance with Article 28 GDPR.',
          'UNISON processes Customer Workspace Data solely on documented instructions from the Customer as expressed through authenticated workspace configurations, RBAC member assignments, and written API instructions.',
        ],
      },
      {
        id: 'dpa-obligations',
        heading: '9.2 Mandatory Processor Obligations',
        paragraphs: [
          'Pursuant to Article 28(3) GDPR, UNISON formally covenants that:',
        ],
        bullets: [
          'Confidentiality: All UNISON personnel and engineering operators authorized to maintain infrastructure are bound by written statutory and contractual confidentiality undertakings.',
          'Sub-Processing Governance: UNISON engages only vetted infrastructure sub-processors listed in Section 10 under written terms no less protective than this DPA.',
          'Assistance with Data Subject Requests & DPIAs: UNISON equips Controllers with self-service export, role revocation, and deletion tools to fulfil Data Subject requests and Data Protection Impact Assessments.',
          'End-of-Contract Deletion: Upon termination of organizational subscriptions, Customers may export all Markdown/JSON artifacts and execute complete tenant purge.',
        ],
      },
    ],
  },
  {
    id: 'third-party-disclosure',
    code: '10',
    title: 'Third-Party Disclosure',
    group: 'Rights & Governance',
    effectiveDate: '1 January 2026',
    version: '2026.1',
    summary:
      'Discloses all authorized technical sub-processors, AI model inference routing, and circumstances governing lawful disclosure.',
    sections: [
      {
        id: 'tpd-subprocessors',
        heading: '10.1 Authorized Infrastructure Sub-Processors',
        paragraphs: [
          'UNISON partners exclusively with vetted technical service providers solely to deliver database persistence, authentication, optional AI synthesis, and optional transactional notification delivery:',
        ],
        table: {
          headers: ['Sub-Processor', 'Service Function', 'Data Scope', 'Safeguard Mechanism'],
          rows: [
            ['Supabase Inc.', 'PostgreSQL Database, RLS Isolation, Auth & Object Storage', 'Profiles, workspaces, notebooks, auth tokens', 'Row-Level Security, TLS 1.3, AES-256 at rest, SCCs'],
            ['Google LLC (Gemini API)', 'Optional server-proxied AI formatting, charts & study synthesis', 'User-submitted prompt excerpts when AI tools invoked', 'Server-side API proxy; zero client secret exposure'],
            ['Resend Inc. (Optional)', 'Transactional workspace notification email delivery', 'Recipient email and explicit notification subject/body', 'Invoked strictly on authenticated notification trigger'],
          ],
        },
      },
      {
        id: 'tpd-compelled',
        heading: '10.2 Law Enforcement & Statutory Disclosures',
        paragraphs: [
          'UNISON shall not disclose workspace data to governmental or regulatory authorities unless strictly compelled by a valid, binding subpoena, court order, or statutory mandate. Unless legally prohibited, UNISON will promptly notify the affected Data Controller prior to disclosure.',
        ],
      },
    ],
  },
  {
    id: 'data-security',
    code: '11',
    title: 'Data Security',
    group: 'Security, IP & Billing',
    effectiveDate: '1 January 2026',
    version: '2026.1',
    summary:
      'Documents the technical and organizational security controls protecting UNISON workspaces under GDPR Article 32.',
    sections: [
      {
        id: 'ds-technical',
        heading: '11.1 Cryptographic & Architectural Safeguards',
        paragraphs: [
          'UNISON maintains layered defense-in-depth protections engineered across transport, application, database, and execution boundaries:',
        ],
        bullets: [
          'Transport & Storage Encryption: All browser-to-API and API-to-database communications enforce HTTPS/TLS; persisted Supabase PostgreSQL volumes and object buckets utilize AES-256 encryption at rest.',
          'PostgreSQL Row-Level Security (RLS): Explicit `SELECT`, `INSERT`, `UPDATE`, and `DELETE` policies restrict every table strictly to verified `auth.uid()` ownership or explicit Owner/Admin/Editor/Viewer workspace grants.',
          'Server-Side Credential Isolation: Service-role keys, AI API keys, and email tokens remain isolated exclusively on Express server endpoints and are never transmitted to frontend JavaScript bundles.',
          'Execution Rate Limiting & Sandbox Hygiene: Dedicated Express rate limiters cap AI calls (40 req/min) and code runner invocations (25 req/min) with sanitized header policies.',
        ],
      },
    ],
  },
  {
    id: 'data-breach-procedure',
    code: '12',
    title: 'Data Breach Procedure',
    group: 'Security, IP & Billing',
    effectiveDate: '1 January 2026',
    version: '2026.1',
    summary:
      'Sets forth UNISON mandatory incident containment, 72-hour supervisory authority notification, and affected user communication protocols under Articles 33-34 GDPR.',
    sections: [
      {
        id: 'dbp-response',
        heading: '12.1 Incident Detection, Containment & Forensics',
        paragraphs: [
          'Upon discovering any suspected or confirmed Personal Data Breach involving unauthorized access, alteration, or exfiltration of tenant records, UNISON initiates immediate containment: rotating affected credentials, revoking compromised JWT sessions, isolating affected server processes, and preserving forensic audit logs.',
        ],
      },
      {
        id: 'dbp-notification',
        heading: '12.2 72-Hour Supervisory & Data Subject Notification',
        paragraphs: [
          'In strict compliance with Article 33 GDPR, where a confirmed breach is likely to result in a risk to the rights and freedoms of natural persons, UNISON shall notify the competent supervisory authority without undue delay and no later than seventy-two (72) hours after becoming aware of the breach.',
          'Where a breach is likely to result in a high risk to affected individuals pursuant to Article 34 GDPR, UNISON shall communicate directly with affected Users and Organizational Controllers without undue delay detailing the nature of the incident, affected data categories, likely consequences, and concrete remediation steps.',
        ],
      },
    ],
  },
  {
    id: 'intellectual-property',
    code: '13',
    title: 'Intellectual Property',
    group: 'Security, IP & Billing',
    effectiveDate: '1 January 2026',
    version: '2026.1',
    summary:
      'Clarifies complete user ownership of authored Markdown notebooks and courses versus UNISON proprietary platform rights.',
    sections: [
      {
        id: 'ip-user',
        heading: '13.1 Complete User Ownership of Workspace Content',
        paragraphs: [
          'You retain one hundred percent (100%) of all copyright, moral rights, database rights, and intellectual property title to every document, Markdown file, MindMap, course curriculum, code snippet, mathematical formulation, and diagram you author or import into JottingLabs.',
          'UNISON requires only a strictly limited technical licence to store, render, synchronize across your authorized devices, and display publicly where you explicitly toggle a document or course to published read-only mode.',
        ],
      },
      {
        id: 'ip-unison',
        heading: '13.2 UNISON Proprietary Marks & Platform Code',
        paragraphs: [
          'The trademarks "UNISON", "JottingLabs", visual logos, typography systems, user interface architecture, backend orchestration logic, and non-open-source proprietary software modules remain the exclusive intellectual property of UNISON. No implied licence is granted to resell, white-label, or reverse-engineer proprietary UNISON components.',
        ],
      },
    ],
  },
  {
    id: 'open-source-licences',
    code: '14',
    title: 'Open-Source Licences',
    group: 'Security, IP & Billing',
    effectiveDate: '1 January 2026',
    version: '2026.1',
    summary:
      'Provides formal attribution and third-party open-source software licence notices incorporated within the UNISON JottingLabs runtime.',
    sections: [
      {
        id: 'osl-notice',
        heading: '14.1 Third-Party Open-Source Software Attribution',
        paragraphs: [
          'UNISON acknowledges and complies with all open-source software licences embedded in the JottingLabs client and server bundles. All rights remain with their respective upstream maintainers under their governing permissive licences:',
        ],
        table: {
          headers: ['Package / Library', 'Functional Role in UNISON', 'Licence'],
          rows: [
            ['react & react-dom', 'Declarative User Interface Rendering Engine', 'MIT'],
            ['@supabase/supabase-js', 'PostgreSQL, Auth, Realtime & Storage SDK', 'MIT'],
            ['@google/genai', 'Server-Side Gemini AI Synthesis Client', 'Apache-2.0'],
            ['react-markdown, remark-gfm, remark-math, rehype-katex', 'Open Markdown, Tables & LaTeX Pipeline', 'MIT'],
            ['katex', 'High-Precision Mathematical Typesetting', 'MIT'],
            ['markmap-lib & markmap-view', 'Interactive MindMap Structure Visualization', 'MIT'],
            ['mermaid', 'Flowchart, Sequence & Architecture Diagrams', 'MIT'],
            ['recharts', 'Workspace Usage & Telemetry Bar Visualization', 'MIT'],
            ['@monaco-editor/react', 'Source Code & Markdown Block Editing', 'MIT'],
            ['lucide-react', 'Vector Interface Iconography', 'ISC'],
            ['jspdf & docx', 'Document Portability (PDF & DOCX Exports)', 'MIT'],
            ['express, helmet, cors, express-rate-limit', 'Backend API Server & Security Middleware', 'MIT / ISC'],
          ],
        },
      },
    ],
  },
  {
    id: 'payments-subscriptions',
    code: '15',
    title: 'Payments & Subscriptions',
    group: 'Security, IP & Billing',
    effectiveDate: '1 January 2026',
    version: '2026.1',
    summary:
      'Defines pricing tiers, monthly billing cycles, document quota metering, upgrades, downgrades, and cancellation rights for UNISON workspaces.',
    sections: [
      {
        id: 'ps-tiers',
        heading: '15.1 Authorized Subscription Tiers & Quotas (Taxes Included)',
        paragraphs: [
          `UNISON offers transparent monthly plans engineered for sustainable infrastructure operation across individual researchers and collaborative teams. All listed Pro and Team rates include applicable taxes (${COMPANY_DETAILS.vatRateLabel}); valid GST/VAT tax invoices are issued for every paid billing cycle:`,
        ],
        table: {
          headers: ['Tier Name', 'Monthly Fee (Incl. GST / VAT)', 'Document & Storage Entitlement', 'Export & Governance Features'],
          rows: [
            ['Free', '₹0 / month', 'Device-only documents and workspaces (subject to available local capacity); no cloud storage', 'Open Markdown + [[wikilinks]], Graph View, CSV/JSON usage export'],
            ['Pro', '₹799 / month (incl. 18% GST / regional VAT)', 'Unlimited documents, 15 MB storage limit, personal vaults', 'AI synthesis, multi-language sandboxed execution, Markdown/PDF/DOCX exports'],
            ['Team', '₹1,599 / month (incl. 18% GST / regional VAT)', 'Unlimited documents, 30 MB storage limit, up to 5 seats', 'Owner/Admin/Editor/Viewer RBAC, Supabase Realtime sync, team audit reports'],
          ],
        },
      },
      {
        id: 'ps-cancellation',
        heading: '15.2 Upgrades, Downgrades, 14-Day Refund & Cancellation Rights',
        paragraphs: [
          'Users may switch between Free, Pro (₹799/month incl. GST/VAT), and Team (₹1,599/month incl. GST/VAT) tiers at any time within Workspace Profile Settings. The Free tier stores workspace content on the user’s device and has no cloud storage allocation. Before downgrading, export a local backup of cloud content. Legacy cloud data is not automatically deleted by a plan change; arrange an authorized export or deletion through the account data controls.',
          `Clear Cancellation Rights: ${COMPANY_DETAILS.cancellationNotice} To request a statutory 14-day cooling-off refund or billing invoice adjustment, contact ${COMPANY_DETAILS.supportEmail} with your account email or invoice reference.`,
        ],
      },
    ],
  },
];

export function renderLegalDocAsMarkdown(doc: LegalDocumentDefinition): string {
  const lines: string[] = [
    `# ${doc.code} - ${doc.title}`,
    `**Governing Entity:** UNISON | **Version:** ${doc.version} | **Effective Date:** ${doc.effectiveDate}`,
    '',
    `> ${doc.summary}`,
    '',
  ];

  for (const sec of doc.sections) {
    lines.push(`## ${sec.heading}`, '');
    for (const p of sec.paragraphs) {
      lines.push(p, '');
    }
    if (sec.bullets && sec.bullets.length > 0) {
      for (const b of sec.bullets) {
        lines.push(`- ${b}`);
      }
      lines.push('');
    }
    if (sec.table) {
      lines.push(`| ${sec.table.headers.join(' | ')} |`);
      lines.push(`| ${sec.table.headers.map(() => '---').join(' | ')} |`);
      for (const row of sec.table.rows) {
        lines.push(`| ${row.join(' | ')} |`);
      }
      lines.push('');
    }
  }

  lines.push('---', `Issued by UNISON. Document Code ${doc.code}, Version ${doc.version}.`);
  return lines.join('\n');
}

export function renderDpaCertificateMarkdown(userEmail?: string, acceptedAt?: string | null): string {
  const dpaDoc = UNISON_LEGAL_DOCUMENTS.find((d) => d.id === 'data-processing-agreements');
  const timestamp = acceptedAt || new Date().toISOString();
  return [
    '# UNISON DATA PROCESSING ADDENDUM (GDPR ARTICLE 28)',
    '',
    `- **Data Processor:** UNISON`,
    `- **Customer Controller Account:** ${userEmail || 'Authorized UNISON Workspace Controller'}`,
    `- **DPA Version:** 2026.1`,
    `- **Execution / Verification Timestamp (UTC):** ${timestamp}`,
    '',
    'This electronic record affirms execution of the UNISON Data Processing Addendum (Document Code 09, Version 2026.1) pursuant to Article 28 of Regulation (EU) 2016/679 (GDPR).',
    '',
    dpaDoc ? renderLegalDocAsMarkdown(dpaDoc) : '',
  ].join('\n');
}
