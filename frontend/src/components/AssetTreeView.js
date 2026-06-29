import React, { useState } from 'react';
import { CaretRight, CaretDown, Package } from '@phosphor-icons/react';

// Flatten the tree into a list with visibility based on expanded set
function flatten(nodes, expanded, level, result) {
  for (let i = 0; i < nodes.length; i++) {
    const n = nodes[i];
    result.push({ node: n, level, hasChildren: n.children && n.children.length > 0 });
    if (n.children && n.children.length > 0 && expanded.has(n.asset_id)) {
      flatten(n.children, expanded, level + 1, result);
    }
  }
  return result;
}

const AssetTreeView = ({ nodes, onSelect, selectedId }) => {
  const initialExpanded = new Set((nodes || []).map((n) => n.asset_id));
  const [expanded, setExpanded] = useState(initialExpanded);

  if (!nodes || nodes.length === 0) {
    return <p className="text-zinc-500 text-sm p-4">No assets</p>;
  }

  const toggle = (id) => {
    const next = new Set(expanded);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setExpanded(next);
  };

  const flat = flatten(nodes, expanded, 0, []);

  return (
    <div className="border border-zinc-800 max-h-[600px] overflow-y-auto" data-testid="asset-tree">
      {flat.map(({ node, level, hasChildren }) => {
        const isSelected = selectedId === node.asset_id;
        const isOpen = expanded.has(node.asset_id);
        return (
          <div
            key={node.asset_id}
            className={`flex items-center gap-1 py-1.5 px-2 cursor-pointer transition-colors ${
              isSelected ? 'bg-yellow-400/20 text-yellow-400' : 'hover:bg-zinc-800'
            }`}
            style={{ paddingLeft: `${level * 20 + 8}px` }}
            onClick={() => onSelect && onSelect(node)}
          >
            {hasChildren ? (
              <button
                onClick={(e) => { e.stopPropagation(); toggle(node.asset_id); }}
                className="text-zinc-400 hover:text-zinc-100"
              >
                {isOpen ? <CaretDown size={14} weight="bold" /> : <CaretRight size={14} weight="bold" />}
              </button>
            ) : (
              <span className="w-3" />
            )}
            <Package size={14} className={node.criticality === 'Critical' ? 'text-red-400' : 'text-zinc-500'} weight="duotone" />
            <span className="font-mono text-xs text-yellow-400">{node.asset_id}</span>
            <span className="text-sm text-zinc-300 truncate">— {node.description}</span>
            {node.criticality === 'Critical' && (
              <span className="ml-auto text-[10px] px-1.5 py-0.5 bg-red-500/20 text-red-400 uppercase">Critical</span>
            )}
          </div>
        );
      })}
    </div>
  );
};

export default AssetTreeView;
