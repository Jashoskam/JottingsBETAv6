import React from 'react';
import { JotDocument, ContentBlock, Attachment, QuickLink, Workspace } from '../types';
import { JottingRightSidebar, JottingRightSidebarProps } from './JottingRightSidebar';

export interface LeftPanelProps extends JottingRightSidebarProps {
  blocks?: ContentBlock[];
  documentTitle?: string;
  workspaces?: Workspace[];
  activeWorkspaceId?: string;
  attachments?: Attachment[];
  quickLinks?: QuickLink[];
  activeSimulatorUrl?: string;
  selectedSourceIds?: string[];
  onToggleSourceContext?: (id: string) => void;
  onSelectSimulator?: (link: QuickLink) => void;
  onAddAttachment?: (attachment: Attachment) => void;
  onRemoveAttachment?: (id: string) => void;
  onRemoveQuickLink?: (id: string) => void;
  onClearAllSources?: () => void;
  onImportBlocksToDocument?: (blocks: ContentBlock[]) => void;
  onInsertWebCitation?: (title: string, url: string) => void;
  onAddCustomQuickLink?: (link: QuickLink) => void;
  onOpenCourseImporter?: () => void;
}

export const LeftPanel: React.FC<LeftPanelProps> = React.memo((props) => {
  return <JottingRightSidebar {...props} />;
});

LeftPanel.displayName = 'LeftPanel';


