// app/layout/TabPane.jsx
// Mounts a tab's page the first time the tab is opened, then KEEPS it mounted (hidden) when you switch away.
//
// Why: before the refactor all tab state lived in one big component, so half-typed things survived tab switches
// (lab result inputs, pharmacy quantities, search boxes, unsent radiology images, drafts...). Plain
// `{activeTab === 'x' && <Page/>}` would unmount the page and silently throw that away.
// `display: contents` while active means the wrapper adds no box, so layout is identical to before.
import { useState } from 'react';

export function TabPane({ id, activeTab, children }) {
  const active = activeTab === id;
  const [visited, setVisited] = useState(active);
  if (active && !visited) setVisited(true);
  if (!active && !visited) return null;
  return <div style={{ display: active ? 'contents' : 'none' }}>{children}</div>;
}
