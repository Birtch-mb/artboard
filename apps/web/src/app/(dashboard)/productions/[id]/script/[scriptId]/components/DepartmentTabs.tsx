'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Plus, X, Loader2 } from 'lucide-react';

export interface DepartmentNote {
    id?: string;
    department: string;
    items: string[];
}

const DEPARTMENTS: { value: string; label: string; color: string; activeColor: string; panelBorder: string; panelText: string; panelFocus: string }[] = [
    { value: 'ART',      label: 'Art',          color: 'border-rose-800 text-rose-300',     activeColor: 'bg-rose-400 border-rose-400 text-black',     panelBorder: 'border-rose-700/60',    panelText: 'text-rose-300',    panelFocus: 'focus:border-rose-500' },
    { value: 'PROPS',    label: 'Props',        color: 'border-blue-800 text-blue-300',     activeColor: 'bg-blue-400 border-blue-400 text-black',     panelBorder: 'border-blue-700/60',    panelText: 'text-blue-300',    panelFocus: 'focus:border-blue-500' },
    { value: 'SET_DEC',  label: 'Set Dec',      color: 'border-emerald-800 text-emerald-300', activeColor: 'bg-emerald-400 border-emerald-400 text-black', panelBorder: 'border-emerald-700/60', panelText: 'text-emerald-300', panelFocus: 'focus:border-emerald-500' },
    { value: 'CONSTRUCTION', label: 'Construction', color: 'border-slate-600 text-slate-300', activeColor: 'bg-slate-300 border-slate-300 text-black', panelBorder: 'border-slate-500/60',   panelText: 'text-slate-300',   panelFocus: 'focus:border-slate-400' },
    { value: 'SCENIC',   label: 'Scenic',       color: 'border-amber-800 text-amber-300',    activeColor: 'bg-amber-400 border-amber-400 text-black',   panelBorder: 'border-amber-700/60',   panelText: 'text-amber-300',   panelFocus: 'focus:border-amber-500' },
    { value: 'GREENS',   label: 'Greens',       color: 'border-lime-700 text-lime-300',      activeColor: 'bg-lime-400 border-lime-400 text-black',     panelBorder: 'border-lime-600/60',    panelText: 'text-lime-300',    panelFocus: 'focus:border-lime-500' },
    { value: 'SPFX',     label: 'SPFX',         color: 'border-orange-800 text-orange-300',  activeColor: 'bg-orange-400 border-orange-400 text-black', panelBorder: 'border-orange-700/60',  panelText: 'text-orange-300',  panelFocus: 'focus:border-orange-500' },
    { value: 'VFX',      label: 'VFX',          color: 'border-cyan-800 text-cyan-300',      activeColor: 'bg-cyan-400 border-cyan-400 text-black',     panelBorder: 'border-cyan-700/60',    panelText: 'text-cyan-300',    panelFocus: 'focus:border-cyan-500' },
    { value: 'GRIP',     label: 'Grip',         color: 'border-stone-600 text-stone-300',    activeColor: 'bg-stone-300 border-stone-300 text-black',   panelBorder: 'border-stone-500/60',   panelText: 'text-stone-300',   panelFocus: 'focus:border-stone-400' },
    { value: 'ELECTRIC', label: 'Electric',     color: 'border-yellow-800 text-yellow-300',  activeColor: 'bg-yellow-400 border-yellow-400 text-black', panelBorder: 'border-yellow-700/60',  panelText: 'text-yellow-300',  panelFocus: 'focus:border-yellow-500' },
    { value: 'LOCATION', label: 'Location',     color: 'border-teal-800 text-teal-300',      activeColor: 'bg-teal-400 border-teal-400 text-black',     panelBorder: 'border-teal-700/60',    panelText: 'text-teal-300',    panelFocus: 'focus:border-teal-500' },
    { value: 'CAMERA',   label: 'Camera',       color: 'border-sky-800 text-sky-300',        activeColor: 'bg-sky-400 border-sky-400 text-black',       panelBorder: 'border-sky-700/60',     panelText: 'text-sky-300',     panelFocus: 'focus:border-sky-500' },
    { value: 'PLAYBACK', label: 'Playback',     color: 'border-violet-800 text-violet-300',  activeColor: 'bg-violet-400 border-violet-400 text-black', panelBorder: 'border-violet-700/60',  panelText: 'text-violet-300',  panelFocus: 'focus:border-violet-500' },
];

function DepartmentItemsPanel({
    dept,
    note,
    canEdit,
    onSaveItems,
    productionId,
    assetIdByKey,
}: {
    dept: (typeof DEPARTMENTS)[number];
    note: DepartmentNote;
    canEdit: boolean;
    onSaveItems: (items: string[]) => Promise<void>;
    productionId: string;
    assetIdByKey: Map<string, string>;
}) {
    const [draft, setDraft] = useState('');
    const [saving, setSaving] = useState(false);

    const addItem = async () => {
        const text = draft.trim();
        if (!text || saving) return;
        setSaving(true);
        try {
            await onSaveItems([...note.items, text]);
            setDraft('');
        } finally {
            setSaving(false);
        }
    };

    const removeItem = async (idx: number) => {
        if (saving) return;
        setSaving(true);
        try {
            await onSaveItems(note.items.filter((_, i) => i !== idx));
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className={`flex flex-wrap items-center gap-1.5 rounded-md border bg-neutral-900 px-2.5 py-1.5 ${dept.panelBorder}`}>
            <span className={`text-[11px] font-semibold uppercase tracking-wide shrink-0 ${dept.panelText}`}>
                {dept.label} {note.items.length > 0 && `(${note.items.length})`}
            </span>

            {note.items.map((item, idx) => {
                const assetId = assetIdByKey.get(`${dept.value}::${item.toLowerCase()}`);
                return (
                    <span
                        key={idx}
                        className="inline-flex items-center gap-1 rounded-full border border-neutral-700 bg-neutral-800 px-2 py-0.5 text-[11px] text-neutral-300"
                    >
                        {assetId ? (
                            <Link
                                href={`/productions/${productionId}/assets/${assetId}`}
                                target="_blank"
                                className="hover:text-white hover:underline transition-colors"
                            >
                                {item}
                            </Link>
                        ) : (
                            item
                        )}
                        {canEdit && (
                            <button
                                onClick={() => removeItem(idx)}
                                disabled={saving}
                                className="text-neutral-500 hover:text-red-400 transition-colors ml-0.5 disabled:opacity-50"
                            >
                                <X className="h-2.5 w-2.5" />
                            </button>
                        )}
                    </span>
                );
            })}

            {canEdit && (
                <div className="flex items-center gap-1 flex-1 min-w-[8rem]">
                    <input
                        type="text"
                        value={draft}
                        onChange={(e) => setDraft(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                                e.preventDefault();
                                addItem();
                            }
                        }}
                        placeholder="Add note or item…"
                        className={`flex-1 min-w-0 rounded-md border border-neutral-700 bg-neutral-950 px-2 py-1 text-[11px] text-neutral-200 placeholder-neutral-600 focus:outline-none ${dept.panelFocus}`}
                    />
                    <button
                        type="button"
                        onClick={addItem}
                        disabled={saving || !draft.trim()}
                        className="flex items-center justify-center h-6 w-6 shrink-0 rounded-md bg-brand-primary text-white hover:bg-brand-primary/90 transition-colors disabled:opacity-50"
                        title="Add item"
                    >
                        {saving ? <Loader2 className="h-3 w-3 animate-spin" /> : <Plus className="h-3 w-3" />}
                    </button>
                </div>
            )}
        </div>
    );
}

export default function DepartmentTabs({
    productionId,
    sceneId,
    token,
    departmentNotes,
    canEdit,
    onChange,
    onSceneAssetsChange,
    sceneAssets = [],
}: {
    productionId: string;
    sceneId: string;
    token: string;
    departmentNotes: DepartmentNote[];
    canEdit: boolean;
    onChange: (notes: DepartmentNote[]) => void;
    onSceneAssetsChange?: (assets: any[]) => void;
    sceneAssets?: { id: string; name: string; department: string }[];
}) {
    const apiUrl = '/api/proxy';
    const [togglingDept, setTogglingDept] = useState<string | null>(null);

    const selectedByDept = new Map(departmentNotes.map((d) => [d.department, d]));
    const selectedDepartments = DEPARTMENTS.filter((d) => selectedByDept.has(d.value));

    const assetIdByKey = new Map(
        sceneAssets.map((a) => [`${a.department}::${a.name.toLowerCase()}`, a.id]),
    );

    const toggleDept = async (dept: string) => {
        if (!canEdit || togglingDept) return;
        const existing = selectedByDept.get(dept);
        setTogglingDept(dept);
        try {
            if (existing) {
                await fetch(
                    `${apiUrl}/productions/${productionId}/scenes/${sceneId}/departments/${dept}`,
                    { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } },
                );
                onChange(departmentNotes.filter((d) => d.department !== dept));
            } else {
                const res = await fetch(
                    `${apiUrl}/productions/${productionId}/scenes/${sceneId}/departments/${dept}`,
                    {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                        body: JSON.stringify({}),
                    },
                );
                if (res.ok) {
                    const created = await res.json();
                    onChange([...departmentNotes, { id: created.id, department: dept, items: created.items ?? [] }]);
                }
            }
        } finally {
            setTogglingDept(null);
        }
    };

    const saveItems = async (dept: string, items: string[]) => {
        const res = await fetch(
            `${apiUrl}/productions/${productionId}/scenes/${sceneId}/departments/${dept}/items`,
            {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                body: JSON.stringify({ items }),
            },
        );
        if (res.ok) {
            const updated = await res.json();
            onChange([
                ...departmentNotes.filter((d) => d.department !== dept),
                { id: updated.id, department: dept, items: updated.items ?? [] },
            ]);
            if (updated.sceneAssets) onSceneAssetsChange?.(updated.sceneAssets);
        }
    };

    return (
        <div className="flex flex-col gap-1.5">
            <div className="flex flex-wrap gap-1.5">
                {DEPARTMENTS.map((dept) => {
                    const selected = selectedByDept.has(dept.value);
                    return (
                        <button
                            key={dept.value}
                            type="button"
                            onClick={() => toggleDept(dept.value)}
                            disabled={!canEdit || togglingDept === dept.value}
                            className={`flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs transition-colors disabled:opacity-50 ${selected
                                    ? `${dept.activeColor} font-bold border-2 shadow-sm`
                                    : `font-medium bg-neutral-900 ${dept.color} hover:bg-neutral-800`
                                }`}
                        >
                            {togglingDept === dept.value ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                                dept.label
                            )}
                        </button>
                    );
                })}
            </div>

            {selectedDepartments.length > 0 && (
                <div className="flex flex-col gap-1.5">
                    {selectedDepartments.map((dept) => (
                        <DepartmentItemsPanel
                            key={dept.value}
                            dept={dept}
                            note={selectedByDept.get(dept.value)!}
                            canEdit={canEdit}
                            onSaveItems={(items) => saveItems(dept.value, items)}
                            productionId={productionId}
                            assetIdByKey={assetIdByKey}
                        />
                    ))}
                </div>
            )}
        </div>
    );
}
