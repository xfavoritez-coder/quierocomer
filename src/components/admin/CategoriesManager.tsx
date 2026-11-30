"use client";

import { useState, useEffect, useRef } from "react";
import { DndContext, closestCenter, PointerSensor, useSensor, useSensors, DragEndEvent } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy, useSortable, arrayMove } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Eye, EyeOff, MoreVertical, GripVertical } from "lucide-react";
import SkeletonLoading from "@/components/admin/SkeletonLoading";

const F = "var(--font-display)";
const FB = "var(--font-body)";

interface Dish { id: string; name: string; photos: string[]; price: number; discountPrice?: number | null; position: number; isActive?: boolean; tags?: string[]; isHero?: boolean; }
interface Category { id: string; name: string; position: number; isActive: boolean; dishType?: string; hideFromEcommerce?: boolean; _count?: { dishes: number }; scheduleDays?: number[]; scheduleStart?: string | null; scheduleEnd?: string | null; }
const DISH_TYPE_LABELS: Record<string, { label: string; emoji: string }> = {
  food: { label: "Platos de fondo", emoji: "🍽️" },
  entry: { label: "Entradas", emoji: "🥗" },
  drink: { label: "Bebestibles", emoji: "🥤" },
  coffee: { label: "Café/Té", emoji: "☕" },
  dessert: { label: "Postres", emoji: "🍰" },
  extra: { label: "Extras", emoji: "🔧" },
};

interface Props {
  restaurantId: string;
  allDishes: any[];
  onDishesChange: (dishes: any[]) => void;
  onEditDish?: (dish: any) => void;
  onToggleFeatured?: (dishId: string) => void;
  onToggleVisibility?: (dishId: string, isActive: boolean) => void;
  onPhotoClick?: (url: string) => void;
  activeMenuGroupId?: string | null;
  menuGroups?: { id: string; name: string; categories: { id: string }[] }[];
  canHighlight?: boolean;
  hasEcommerce?: boolean;
  onToggleEcommerce?: (id: string, hide: boolean) => void;
}

function SortableDish({ dish, onMove, onEdit, onToggleFeatured, onToggleVisibility, onPhotoClick, categories, currentCatId, canHighlight }: { dish: Dish; onMove: (dishId: string, toCatId: string) => void; onEdit?: (dish: Dish) => void; onToggleFeatured?: (dishId: string) => void; onToggleVisibility?: (dishId: string, isActive: boolean) => void; onPhotoClick?: (url: string) => void; categories: Category[]; currentCatId: string; canHighlight?: boolean }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: dish.id });
  const [moving, setMoving] = useState(false);
  const isFeatured = (dish.tags?.includes("RECOMMENDED") || false) && canHighlight !== false;

  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.5 : 1 }}>
      <div
        onClick={() => onEdit?.(dish)}
        style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 10px", background: isFeatured ? "linear-gradient(135deg, var(--adm-card) 0%, rgba(244,166,35,0.06) 100%)" : "var(--adm-card)", border: isFeatured ? "1px solid rgba(244,166,35,0.35)" : "1px solid var(--adm-card-border)", borderRadius: 8, marginBottom: 4, opacity: dish.isActive === false ? 0.5 : 1, cursor: onEdit ? "pointer" : undefined }}
      >
        <div {...attributes} {...listeners} onClick={e => e.stopPropagation()} style={{ cursor: "grab", padding: "4px 2px", color: "var(--adm-text3)", fontSize: "0.8rem", touchAction: "none" }}>⠿</div>
        <span style={{ fontFamily: F, fontSize: "0.78rem", color: dish.isActive === false ? "var(--adm-text3)" : "var(--adm-text)", flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", textDecoration: dish.isActive === false ? "line-through" : "none" }}>
          {isFeatured && <span style={{ color: "#F4A623", marginRight: 4 }}>★</span>}
          {dish.isActive === false && <span style={{ fontSize: "0.65rem", color: "var(--adm-text3)", marginRight: 4 }}>oculto</span>}
          {dish.name}
        </span>
        <span style={{ fontFamily: F, fontSize: "0.72rem", color: "var(--adm-text3)", flexShrink: 0 }}>
          {dish.discountPrice
            ? <><span style={{ color: "#F4A623", fontWeight: 700 }}>${Math.min(dish.price, dish.discountPrice).toLocaleString("es-CL")}</span></>
            : `$${dish.price?.toLocaleString("es-CL")}`
          }
        </span>
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--adm-text3)" strokeWidth="2" strokeLinecap="round" style={{ flexShrink: 0, opacity: 0.4 }}><path d="M9 6l6 6-6 6" /></svg>
      </div>
      {moving && (
        <div style={{ display: "flex", gap: 4, flexWrap: "wrap", padding: "4px 0 8px 42px" }}>
          {categories.filter(c => c.id !== currentCatId).map(c => (
            <button key={c.id} onClick={() => { onMove(dish.id, c.id); setMoving(false); }} style={{ padding: "3px 10px", borderRadius: 50, border: "1px solid var(--adm-card-border)", background: "transparent", fontFamily: F, fontSize: "0.68rem", color: "var(--adm-text2)", cursor: "pointer" }}>
              {c.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ── Icon button shared style ── */
const iconBtnStyle: React.CSSProperties = {
  width: 32, height: 32, borderRadius: 8, background: "transparent",
  border: "none", color: "#888", cursor: "pointer", display: "flex",
  alignItems: "center", justifyContent: "center", padding: 0, flexShrink: 0,
};

const DAY_LABELS = ["D", "L", "M", "Mi", "J", "V", "S"];

function SortableCategory({ category, allCategories, dishes, onReorder, onMove, onEditDish, onToggleFeatured, onToggleVisibility, onPhotoClick, onAddDish, onRename, onToggle, onDelete, onTypeChange, onScheduleChange, onToggleEcommerce, hasEcommerce, menuGroupLabel, menuGroupOptions, onAssignMenuGroup, canHighlight }: {
  category: Category;
  allCategories: Category[];
  dishes: Dish[];
  onReorder: (catId: string, dishIds: string[]) => void;
  onEditDish?: (dish: Dish) => void;
  onToggleFeatured?: (dishId: string) => void;
  onToggleVisibility?: (dishId: string, isActive: boolean) => void;
  onPhotoClick?: (url: string) => void;
  onAddDish?: (categoryId: string) => void;
  onMove: (dishId: string, toCatId: string) => void;
  onRename: (id: string, name: string) => void;
  onToggle: (id: string, isActive: boolean) => void;
  onDelete: (id: string) => void;
  onTypeChange: (id: string, dishType: string) => void;
  onScheduleChange: (id: string, scheduleDays: number[], scheduleStart: string | null, scheduleEnd: string | null) => void;
  onToggleEcommerce?: (id: string, hide: boolean) => void;
  hasEcommerce?: boolean;
  menuGroupLabel?: string | null;
  menuGroupOptions?: { id: string; name: string }[];
  onAssignMenuGroup?: (categoryId: string, menuGroupId: string | null) => void;
  canHighlight?: boolean;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: category.id });
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState(category.name);
  const [menuOpen, setMenuOpen] = useState(false);
  const [changingType, setChangingType] = useState(false);
  const [showSchedule, setShowSchedule] = useState(false);
  const [schDays, setSchDays] = useState<number[]>(category.scheduleDays || []);
  const [schStart, setSchStart] = useState(category.scheduleStart || "");
  const [schEnd, setSchEnd] = useState(category.scheduleEnd || "");
  const menuRef = useRef<HTMLDivElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);

  const toggleExpanded = () => {
    const next = !expanded;
    setExpanded(next);
    if (next) {
      setTimeout(() => rowRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    }
  };

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  const handleDishDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = dishes.findIndex(d => d.id === active.id);
    const newIndex = dishes.findIndex(d => d.id === over.id);
    const reordered = arrayMove(dishes, oldIndex, newIndex);
    onReorder(category.id, reordered.map(d => d.id));
  };

  const hiddenCount = dishes.filter(d => d.isActive === false).length;
  const dt = DISH_TYPE_LABELS[category.dishType || "food"] || DISH_TYPE_LABELS.food;
  const isHidden = !category.isActive;

  // Close menu/type dropdown on outside click
  const typeRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!menuOpen && !changingType) return;
    const handler = (e: MouseEvent) => {
      if (menuOpen && menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
      if (changingType && typeRef.current && !typeRef.current.contains(e.target as Node)) setChangingType(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [menuOpen, changingType]);

  return (
    <div ref={(node) => { setNodeRef(node); (rowRef as React.MutableRefObject<HTMLDivElement | null>).current = node; }} style={{ transform: CSS.Transform.toString(transform), transition, opacity: isDragging ? 0.5 : 1, marginBottom: 8 }}>
      {/* Category row */}
      <div
        onClick={toggleExpanded}
        style={{
          background: isHidden ? "var(--adm-bg)" : "var(--adm-card)",
          border: "0.5px solid var(--adm-card-border)",
          borderRadius: 12,
          padding: 12,
          display: "flex",
          gap: 10,
          alignItems: "center",
          opacity: isHidden ? 0.7 : 1,
          cursor: "pointer",
          overflow: (expanded || changingType || menuOpen) ? "visible" : "hidden",
          ...(expanded ? { borderBottomLeftRadius: 0, borderBottomRightRadius: 0 } : {}),
          ...((changingType || menuOpen) ? { zIndex: 50, position: "relative" as const } : {}),
        }}
      >
        {/* Drag handle */}
        <div
          {...attributes} {...listeners}
          onClick={e => e.stopPropagation()}
          style={{ width: 24, height: 24, color: "#C5C0B5", fontSize: 14, cursor: "grab", touchAction: "none", display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}
        >
          <GripVertical size={16} />
        </div>

        {/* Body */}
        {editing ? (
          <div style={{ flex: 1, display: "flex", gap: 8, alignItems: "center" }} onClick={e => e.stopPropagation()}>
            <input value={editName} onChange={e => setEditName(e.target.value)} onKeyDown={e => { if (e.key === "Enter") { onRename(category.id, editName); setEditing(false); } }} style={{ flex: 1, padding: "4px 8px", background: "var(--adm-input)", border: "none", borderRadius: 6, fontFamily: F, fontSize: "0.85rem", fontWeight: 600, color: "var(--adm-text)", outline: "none" }} autoFocus />
            <button onClick={() => { onRename(category.id, editName); setEditing(false); }} style={{ padding: "4px 12px", background: "#F4A623", color: "white", border: "none", borderRadius: 6, fontFamily: F, fontSize: "0.68rem", fontWeight: 600, cursor: "pointer" }}>OK</button>
            <button onClick={() => setEditing(false)} style={{ padding: "4px 8px", background: "none", border: "1px solid rgba(0,0,0,0.08)", borderRadius: 6, fontFamily: F, fontSize: "0.68rem", color: "#888", cursor: "pointer" }}>X</button>
          </div>
        ) : (
          <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 4 }}>
            {/* Name */}
            <span style={{ fontFamily: F, fontSize: "14.5px", fontWeight: 500, color: isHidden ? "var(--adm-text3)" : "var(--adm-text)", letterSpacing: "-0.1px", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", display: "flex", alignItems: "center", gap: 6 }}>
              {category.name}
              {menuGroupLabel && (
                <span style={{ fontFamily: F, fontSize: 9, fontWeight: 600, color: "#F4A623", background: "rgba(244,166,35,0.1)", padding: "2px 7px", borderRadius: 999, letterSpacing: "0.3px", flexShrink: 0 }}>
                  {menuGroupLabel}
                </span>
              )}
              {category.hideFromEcommerce && (
                <span style={{ fontFamily: F, fontSize: 9, fontWeight: 600, color: "#f97316", background: "rgba(249,115,22,0.1)", padding: "2px 7px", borderRadius: 999, letterSpacing: "0.3px", flexShrink: 0 }}>
                  Solo QR
                </span>
              )}
            </span>
            {/* Meta row */}
            <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
              <span style={{ fontFamily: FB, fontSize: 11, color: "#888" }}>
                {dishes.length} producto{dishes.length !== 1 ? "s" : ""}
              </span>
              {hiddenCount > 0 && (
                <span style={{ fontFamily: F, fontSize: 9, fontWeight: 500, color: "#6B5544", background: "var(--adm-hover)", padding: "2px 6px", borderRadius: 999, letterSpacing: "0.2px" }}>
                  {hiddenCount} oculto{hiddenCount !== 1 ? "s" : ""}
                </span>
              )}
              {isHidden && (
                <span style={{ fontFamily: F, fontSize: 9, fontWeight: 500, color: "#6B5544", background: "var(--adm-hover)", padding: "2px 6px", borderRadius: 999, letterSpacing: "0.2px" }}>
                  Toda oculta
                </span>
              )}
              {category.scheduleDays && category.scheduleDays.length > 0 && (
                <span style={{ fontFamily: F, fontSize: 9, fontWeight: 500, color: "#2563eb", background: "rgba(37,99,235,0.08)", padding: "2px 6px", borderRadius: 999, letterSpacing: "0.2px" }}>
                  🕐 {category.scheduleDays.map(d => DAY_LABELS[d]).join("-")}{category.scheduleStart ? ` ${category.scheduleStart}` : ""}{category.scheduleEnd ? `-${category.scheduleEnd}` : ""}
                </span>
              )}
            </div>
          </div>
        )}

        {/* Actions */}
        {!editing && (
          <div style={{ flexShrink: 0, display: "flex", gap: 2, alignItems: "center" }} onClick={e => e.stopPropagation()}>
            {/* Type badge */}
            <div ref={typeRef} style={{ position: "relative" }}>
              <span onClick={() => setChangingType(!changingType)} style={{ fontFamily: F, fontSize: 11, fontWeight: 500, padding: "3px 8px", borderRadius: 999, background: changingType ? "#854F0B" : "var(--adm-input)", color: changingType ? "#fff" : "#854F0B", letterSpacing: "0.1px", whiteSpace: "nowrap", opacity: isHidden ? 0.6 : 1, cursor: "pointer", transition: "all 0.15s" }}>
                {dt.label} ▾
              </span>
              {changingType && (
                <div style={{
                  position: "absolute", top: "calc(100% + 4px)", right: 0, zIndex: 100,
                  background: "var(--adm-card)", border: "0.5px solid var(--adm-card-border)", borderRadius: 10,
                  boxShadow: "0 4px 20px rgba(0,0,0,0.12)", padding: 4, minWidth: 150,
                }}>
                  {Object.entries(DISH_TYPE_LABELS).map(([key, v]) => (
                    <button
                      key={key}
                      onClick={() => { onTypeChange(category.id, key); setChangingType(false); }}
                      style={{
                        display: "flex", alignItems: "center", gap: 6, width: "100%",
                        padding: "8px 10px", border: "none", borderRadius: 6, cursor: "pointer",
                        background: (category.dishType || "food") === key ? "var(--adm-input)" : "transparent",
                        fontFamily: F, fontSize: "0.72rem", fontWeight: 500, color: "#854F0B",
                        textAlign: "left",
                      }}
                    >
                      {v.emoji} {v.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {/* Add dish */}
            {onAddDish && (
              <button
                onClick={() => onAddDish(category.id)}
                style={iconBtnStyle}
                title="Agregar producto"
              >
                <span style={{ fontSize: 18, lineHeight: 1, fontWeight: 300, color: "#F4A623" }}>+</span>
              </button>
            )}
            {/* Visibility toggle */}
            <button
              onClick={() => onToggle(category.id, !category.isActive)}
              style={iconBtnStyle}
              title={isHidden ? "Mostrar categoría" : "Ocultar categoría"}
            >
              {isHidden ? <EyeOff size={16} color="#C5C0B5" /> : <Eye size={16} />}
            </button>
            {/* Menu */}
            <div style={{ position: "relative" }} ref={menuRef}>
              <button onClick={() => setMenuOpen(!menuOpen)} style={iconBtnStyle}>
                <MoreVertical size={16} />
              </button>
              {menuOpen && (
                <div style={{
                  position: "absolute", right: 0, top: "100%", marginTop: 4, width: 180,
                  background: "var(--adm-card)", border: "0.5px solid var(--adm-card-border)", borderRadius: 10,
                  boxShadow: "0 4px 20px rgba(0,0,0,0.12)", zIndex: 100, overflow: "hidden",
                }}>
                  <button
                    onClick={() => { setMenuOpen(false); setEditing(true); setEditName(category.name); }}
                    style={{ width: "100%", padding: "10px 14px", background: "none", border: "none", textAlign: "left", fontFamily: F, fontSize: 13, color: "var(--adm-text)", cursor: "pointer" }}
                  >
                    Editar nombre
                  </button>
                  <button
                    onClick={() => { setMenuOpen(false); setChangingType(true); }}
                    style={{ width: "100%", padding: "10px 14px", background: "none", border: "none", textAlign: "left", fontFamily: F, fontSize: 13, color: "var(--adm-text)", cursor: "pointer", borderTop: "0.5px solid var(--adm-card-border)" }}
                  >
                    Cambiar tipo
                  </button>
                  <button
                    onClick={() => { setMenuOpen(false); setShowSchedule(!showSchedule); }}
                    style={{ width: "100%", padding: "10px 14px", background: "none", border: "none", textAlign: "left", fontFamily: F, fontSize: 13, color: "var(--adm-text)", cursor: "pointer", borderTop: "0.5px solid var(--adm-card-border)" }}
                  >
                    🕐 Horario
                  </button>
                  {hasEcommerce && onToggleEcommerce && (
                    <button
                      onClick={() => { setMenuOpen(false); onToggleEcommerce(category.id, !category.hideFromEcommerce); }}
                      style={{ width: "100%", padding: "10px 14px", background: "none", border: "none", textAlign: "left", fontFamily: F, fontSize: 13, color: category.hideFromEcommerce ? "#4ade80" : "var(--adm-text)", cursor: "pointer", borderTop: "0.5px solid var(--adm-card-border)" }}
                    >
                      {category.hideFromEcommerce ? "🛒 Mostrar en tienda online" : "🛒 Ocultar de tienda online"}
                    </button>
                  )}
                  {menuGroupOptions && menuGroupOptions.length > 0 && onAssignMenuGroup && (
                    <div style={{ borderTop: "0.5px solid var(--adm-card-border)", padding: "6px 14px" }}>
                      <span style={{ fontFamily: F, fontSize: 10, fontWeight: 600, color: "var(--adm-text3)", textTransform: "uppercase", letterSpacing: "0.5px" }}>Menú</span>
                      <div style={{ display: "flex", flexDirection: "column", gap: 2, marginTop: 4 }}>
                        <button
                          onClick={() => { setMenuOpen(false); onAssignMenuGroup(category.id, null); }}
                          style={{ width: "100%", padding: "6px 8px", background: !menuGroupLabel ? "rgba(244,166,35,0.1)" : "none", border: "none", textAlign: "left", fontFamily: F, fontSize: 12, color: !menuGroupLabel ? "#F4A623" : "var(--adm-text2)", cursor: "pointer", borderRadius: 6, fontWeight: !menuGroupLabel ? 600 : 400 }}
                        >
                          Sin asignar
                        </button>
                        {menuGroupOptions.map(g => (
                          <button
                            key={g.id}
                            onClick={() => { setMenuOpen(false); onAssignMenuGroup(category.id, g.id); }}
                            style={{ width: "100%", padding: "6px 8px", background: menuGroupLabel === g.name ? "rgba(244,166,35,0.1)" : "none", border: "none", textAlign: "left", fontFamily: F, fontSize: 12, color: menuGroupLabel === g.name ? "#F4A623" : "var(--adm-text)", cursor: "pointer", borderRadius: 6, fontWeight: menuGroupLabel === g.name ? 600 : 400 }}
                          >
                            {g.name}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                  <button
                    disabled
                    style={{ width: "100%", padding: "10px 14px", background: "none", border: "none", textAlign: "left", fontFamily: F, fontSize: 13, color: "#bbb", cursor: "default", borderTop: "0.5px solid var(--adm-card-border)" }}
                  >
                    Duplicar
                  </button>
                  <button
                    onClick={() => {
                      setMenuOpen(false);
                      if (dishes.length > 0) {
                        if (confirm(`"${category.name}" tiene ${dishes.length} producto(s). ¿Quieres moverlos a otra categoría y eliminarla?`)) {
                          onDelete(category.id);
                        }
                      } else {
                        if (confirm(`¿Eliminar la categoría "${category.name}"?`)) {
                          onDelete(category.id);
                        }
                      }
                    }}
                    style={{ width: "100%", padding: "10px 14px", background: "none", border: "none", textAlign: "left", fontFamily: F, fontSize: 13, color: "#ef4444", cursor: "pointer", borderTop: "0.5px solid var(--adm-card-border)" }}
                  >
                    Eliminar
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Schedule editor */}
      {showSchedule && (
        <div style={{ padding: "14px 16px", background: "var(--adm-card)", border: "0.5px solid var(--adm-card-border)", borderTop: "none", borderRadius: expanded ? 0 : "0 0 12px 12px" }}>
          <p style={{ fontFamily: F, fontSize: "0.72rem", color: "var(--adm-text2)", margin: "0 0 10px", fontWeight: 600 }}>Mostrar esta categoría solo en:</p>
          {/* Day selector */}
          <div style={{ display: "flex", gap: 4, marginBottom: 12 }}>
            {DAY_LABELS.map((label, i) => {
              const active = schDays.includes(i);
              return (
                <button
                  key={i}
                  onClick={() => setSchDays(prev => active ? prev.filter(d => d !== i) : [...prev, i].sort())}
                  style={{
                    width: 34, height: 34, borderRadius: 8, border: "none", cursor: "pointer",
                    background: active ? "#2563eb" : "var(--adm-input)",
                    color: active ? "#fff" : "var(--adm-text3)",
                    fontFamily: F, fontSize: "0.72rem", fontWeight: 600,
                    transition: "all 0.15s",
                  }}
                >
                  {label}
                </button>
              );
            })}
          </div>
          {/* Time range */}
          <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 12 }}>
            <input type="time" value={schStart} onChange={e => setSchStart(e.target.value)} style={{ padding: "6px 10px", borderRadius: 8, border: "1px solid var(--adm-card-border)", background: "var(--adm-input)", fontFamily: F, fontSize: "0.78rem", color: "var(--adm-text)" }} />
            <span style={{ fontFamily: F, fontSize: "0.78rem", color: "var(--adm-text3)" }}>a</span>
            <input type="time" value={schEnd} onChange={e => setSchEnd(e.target.value)} style={{ padding: "6px 10px", borderRadius: 8, border: "1px solid var(--adm-card-border)", background: "var(--adm-input)", fontFamily: F, fontSize: "0.78rem", color: "var(--adm-text)" }} />
          </div>
          {/* Actions */}
          <div style={{ display: "flex", gap: 8 }}>
            <button
              onClick={() => {
                onScheduleChange(category.id, schDays, schStart || null, schEnd || null);
                setShowSchedule(false);
              }}
              style={{ padding: "7px 16px", borderRadius: 8, border: "none", background: "#2563eb", color: "#fff", fontFamily: F, fontSize: "0.74rem", fontWeight: 600, cursor: "pointer" }}
            >
              Guardar
            </button>
            {(schDays.length > 0 || schStart || schEnd) && (
              <button
                onClick={() => {
                  setSchDays([]);
                  setSchStart("");
                  setSchEnd("");
                  onScheduleChange(category.id, [], null, null);
                  setShowSchedule(false);
                }}
                style={{ padding: "7px 16px", borderRadius: 8, border: "1px solid var(--adm-card-border)", background: "transparent", color: "var(--adm-text3)", fontFamily: F, fontSize: "0.74rem", fontWeight: 500, cursor: "pointer" }}
              >
                Quitar horario
              </button>
            )}
          </div>
        </div>
      )}

      {/* Expanded: dish list with drag */}
      {expanded && (
        <div style={{ padding: "0 14px 14px", background: "var(--adm-card)", border: "0.5px solid var(--adm-card-border)", borderTop: "none", borderBottomLeftRadius: 12, borderBottomRightRadius: 12 }}>
          {dishes.length > 0 ? (
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDishDragEnd}>
              <SortableContext items={dishes.map(d => d.id)} strategy={verticalListSortingStrategy}>
                <div style={{ paddingTop: 8 }}>
                  {dishes.map(d => (
                    <SortableDish key={d.id} dish={d} onMove={onMove} onEdit={onEditDish} onToggleFeatured={onToggleFeatured} onToggleVisibility={onToggleVisibility} onPhotoClick={onPhotoClick} categories={allCategories} currentCatId={category.id} canHighlight={canHighlight} />
                  ))}
                </div>
              </SortableContext>
            </DndContext>
          ) : (
            <div style={{ textAlign: "center", padding: "20px 12px" }}>
              <p style={{ fontFamily: F, fontSize: "0.78rem", color: "#888" }}>Sin productos en esta categoría</p>
              {onAddDish ? (
                <button onClick={() => onAddDish(category.id)} style={{ marginTop: 8, padding: "7px 16px", borderRadius: 8, border: "1px solid rgba(244,166,35,0.3)", background: "rgba(244,166,35,0.08)", color: "#F4A623", fontFamily: F, fontSize: "0.75rem", fontWeight: 600, cursor: "pointer" }}>+ Agregar producto</button>
              ) : (
                <p style={{ fontFamily: FB, fontSize: "0.68rem", color: "#888", opacity: 0.6, marginTop: 4 }}>Agrega productos desde la pestaña Productos</p>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function CategoriesManager({ restaurantId, allDishes, onDishesChange, onEditDish, onToggleFeatured, onToggleVisibility, onPhotoClick, activeMenuGroupId, menuGroups, canHighlight, hasEcommerce, onToggleEcommerce }: Props) {
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [newCatName, setNewCatName] = useState("");
  const [showCreateInput, setShowCreateInput] = useState(false);

  // Quick-add dish modal
  const [addingToCatId, setAddingToCatId] = useState<string | null>(null);
  const [quickName, setQuickName] = useState("");
  const [quickPrice, setQuickPrice] = useState("");
  const [quickSaving, setQuickSaving] = useState(false);
  const quickNameRef = useRef<HTMLInputElement>(null);

  const quickAddDish = async () => {
    if (!quickName.trim() || !addingToCatId) return;
    setQuickSaving(true);
    const price = parseInt(quickPrice.replace(/\D/g, "")) || 0;
    const res = await fetch("/api/admin/dishes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ restaurantId, categoryId: addingToCatId, name: quickName.trim(), price }),
    });
    if (res.ok) {
      const dish = await res.json();
      onDishesChange([...allDishes, { ...dish, category: { id: addingToCatId, name: categories.find(c => c.id === addingToCatId)?.name || "" } }]);
      setQuickName("");
      setQuickPrice("");
      // Keep modal open to add more
      setTimeout(() => quickNameRef.current?.focus(), 50);
    }
    setQuickSaving(false);
  };

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }));

  // Listen for FAB click from parent
  useEffect(() => {
    const handler = () => setShowCreateInput(true);
    window.addEventListener("cat-fab-click", handler);
    return () => window.removeEventListener("cat-fab-click", handler);
  }, []);

  useEffect(() => {
    fetch(`/api/admin/categories?restaurantId=${restaurantId}`)
      .then(r => r.json())
      .then(d => { if (Array.isArray(d)) setCategories(d); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [restaurantId]);

  const getDishesForCategory = (catId: string): Dish[] => {
    return allDishes.filter(d => d.categoryId === catId).sort((a, b) => a.position - b.position);
  };

  const createCategory = async () => {
    if (!newCatName.trim()) return;
    const res = await fetch("/api/admin/categories", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId, name: newCatName.trim() }) });
    const cat = await res.json();
    if (res.ok) {
      setCategories(prev => [...prev, { ...cat, _count: { dishes: 0 } }]);
      setNewCatName("");
      setShowCreateInput(false);
      // Auto-assign to active menu group if one is selected
      if (activeMenuGroupId && cat.id) {
        const group = menuGroups?.find(g => g.id === activeMenuGroupId);
        if (group) {
          const updatedCatIds = [...group.categories.map(c => c.id), cat.id];
          fetch("/api/admin/menu-groups", {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: activeMenuGroupId, categoryIds: updatedCatIds }),
          }).catch(() => {});
        }
      }
    }
  };

  const renameCategory = async (id: string, name: string) => {
    await fetch("/api/admin/categories", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, name }) });
    setCategories(prev => prev.map(c => c.id === id ? { ...c, name } : c));
    onDishesChange(allDishes.map(d => d.categoryId === id ? { ...d, category: { ...d.category, name } } : d));
  };

  const toggleCategory = async (id: string, isActive: boolean) => {
    await fetch("/api/admin/categories", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, isActive }) });
    setCategories(prev => prev.map(c => c.id === id ? { ...c, isActive } : c));
  };

  const changeDishType = async (id: string, dishType: string) => {
    await fetch("/api/admin/categories", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, dishType }) });
    setCategories(prev => prev.map(c => c.id === id ? { ...c, dishType } : c));
  };

  const scheduleCategory = async (id: string, scheduleDays: number[], scheduleStart: string | null, scheduleEnd: string | null) => {
    await fetch("/api/admin/categories", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, scheduleDays, scheduleStart, scheduleEnd }) });
    setCategories(prev => prev.map(c => c.id === id ? { ...c, scheduleDays, scheduleStart, scheduleEnd } : c));
  };

  const deleteCategory = async (id: string) => {
    const catDishes = allDishes.filter(d => d.categoryId === id);
    const otherCats = categories.filter(c => c.id !== id);

    // If has dishes, move them to the first other category
    if (catDishes.length > 0 && otherCats.length > 0) {
      const targetCat = otherCats[0];
      for (const d of catDishes) {
        await fetch("/api/admin/dishes/reorder", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ moveDishId: d.id, toCategoryId: targetCat.id }),
        });
      }
      // Update local dishes state
      onDishesChange(allDishes.map(d =>
        d.categoryId === id ? { ...d, categoryId: targetCat.id, category: { id: targetCat.id, name: targetCat.name } } : d
      ));
    }

    const res = await fetch("/api/admin/categories", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) });
    if (res.ok) setCategories(prev => prev.filter(c => c.id !== id));
  };

  const reorderDishes = async (catId: string, dishIds: string[]) => {
    // Update local state
    const updated = allDishes.map(d => {
      const idx = dishIds.indexOf(d.id);
      return idx >= 0 ? { ...d, position: idx } : d;
    });
    onDishesChange(updated);
    // Save to API
    await fetch("/api/admin/dishes/reorder", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId, categoryId: catId, dishIds }) });
  };

  const moveDish = async (dishId: string, toCatId: string) => {
    const toCat = categories.find(c => c.id === toCatId);
    const updated = allDishes.map(d => d.id === dishId ? { ...d, categoryId: toCatId, category: { id: toCatId, name: toCat?.name || "" } } : d);
    onDishesChange(updated);
    await fetch("/api/admin/dishes/reorder", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ moveDishId: dishId, toCategoryId: toCatId }) });
  };

  const handleCategoryDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = categories.findIndex(c => c.id === active.id);
    const newIndex = categories.findIndex(c => c.id === over.id);
    const reordered = arrayMove(categories, oldIndex, newIndex);
    setCategories(reordered);
    await fetch("/api/admin/categories/reorder", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ restaurantId, categoryIds: reordered.map(c => c.id) }) });
  };

  if (loading) return <SkeletonLoading type="cards" />;

  return (
    <div>
      {/* Create */}
      {showCreateInput ? (
        <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
          <input value={newCatName} onChange={e => setNewCatName(e.target.value)} onKeyDown={e => { if (e.key === "Enter") createCategory(); if (e.key === "Escape") { setShowCreateInput(false); setNewCatName(""); } }} placeholder="Nombre de la categoría..." autoFocus
            style={{ flex: 1, padding: "10px 14px", background: "var(--adm-input)", border: "none", borderRadius: 10, color: "var(--adm-text)", fontFamily: F, fontSize: 13, outline: "none" }} />
          <button onClick={createCategory} disabled={!newCatName.trim()} style={{ padding: "10px 16px", background: "#F4A623", color: "white", border: "none", borderRadius: 10, fontFamily: F, fontSize: 13, fontWeight: 600, cursor: "pointer", opacity: !newCatName.trim() ? 0.4 : 1 }}>Crear</button>
          <button onClick={() => { setShowCreateInput(false); setNewCatName(""); }} style={{ padding: "10px 12px", background: "transparent", border: "0.5px solid var(--adm-card-border)", borderRadius: 10, fontFamily: F, fontSize: 13, color: "#888", cursor: "pointer" }}>Cancelar</button>
        </div>
      ) : (
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
          <p style={{ fontFamily: F, fontSize: 13, color: "var(--adm-text2)", margin: 0 }}>Arrastra para reordenar tus categorías</p>
          <button onClick={() => setShowCreateInput(true)} style={{ display: "flex", alignItems: "center", gap: 6, padding: "10px 18px", background: "#F4A623", color: "white", border: "none", borderRadius: 10, fontFamily: F, fontSize: "0.85rem", fontWeight: 700, cursor: "pointer", flexShrink: 0 }}>
            + Nueva categoría
          </button>
        </div>
      )}

      {/* Sortable categories */}
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleCategoryDragEnd}>
        <SortableContext items={categories.map(c => c.id)} strategy={verticalListSortingStrategy}>
          {categories.filter(cat => {
            if (!activeMenuGroupId || !menuGroups?.length) return true;
            const group = menuGroups.find(g => g.id === activeMenuGroupId);
            if (!group) return true;
            return group.categories.some(c => c.id === cat.id);
          }).map(cat => (
            <SortableCategory
              key={cat.id}
              category={cat}
              allCategories={categories}
              dishes={getDishesForCategory(cat.id)}
              onReorder={reorderDishes}
              onMove={moveDish}
              onEditDish={onEditDish}
              onToggleFeatured={onToggleFeatured}
              onToggleVisibility={onToggleVisibility}
              onPhotoClick={onPhotoClick}
              onAddDish={(catId) => { setAddingToCatId(catId); setQuickName(""); setQuickPrice(""); }}
              onRename={renameCategory}
              onToggle={toggleCategory}
              onDelete={deleteCategory}
              onTypeChange={changeDishType}
              onScheduleChange={scheduleCategory}
              hasEcommerce={hasEcommerce}
              onToggleEcommerce={onToggleEcommerce ? async (id, hide) => { await onToggleEcommerce(id, hide); setCategories(prev => prev.map(c => c.id === id ? { ...c, hideFromEcommerce: hide } : c)); } : undefined}
              menuGroupLabel={menuGroups?.length ? menuGroups.find(g => g.categories.some(c => c.id === cat.id))?.name || null : null}
              menuGroupOptions={menuGroups || undefined}
              canHighlight={canHighlight}
              onAssignMenuGroup={menuGroups?.length ? async (categoryId, menuGroupId) => {
                // Remove from current group
                for (const g of menuGroups!) {
                  if (g.categories.some(c => c.id === categoryId)) {
                    const updatedIds = g.categories.filter(c => c.id !== categoryId).map(c => c.id);
                    await fetch("/api/admin/menu-groups", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: g.id, categoryIds: updatedIds }) });
                  }
                }
                // Add to new group
                if (menuGroupId) {
                  const target = menuGroups!.find(g => g.id === menuGroupId);
                  if (target) {
                    const updatedIds = [...target.categories.map(c => c.id), categoryId];
                    await fetch("/api/admin/menu-groups", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: menuGroupId, categoryIds: updatedIds }) });
                  }
                }
                // Refresh categories
                fetch(`/api/admin/categories?restaurantId=${restaurantId}`).then(r => r.json()).then(d => { if (Array.isArray(d)) setCategories(d); });
              } : undefined}
            />
          ))}
        </SortableContext>
      </DndContext>

      {/* Orphan dishes */}
      {(() => {
        const catIds = new Set(categories.map(c => c.id));
        const orphans = allDishes.filter(d => !catIds.has(d.categoryId));
        if (orphans.length === 0) return null;
        return (
          <div style={{ marginTop: 16, padding: "12px 14px", background: "rgba(239,68,68,0.04)", border: "1px solid rgba(239,68,68,0.1)", borderRadius: 10 }}>
            <p style={{ fontFamily: F, fontSize: "0.78rem", color: "#ef4444", fontWeight: 600, margin: "0 0 8px" }}>Platos sin categoría ({orphans.length})</p>
            {orphans.map(d => (
              <div key={d.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 0", borderBottom: "1px solid rgba(239,68,68,0.08)" }}>
                <span style={{ fontFamily: F, fontSize: "0.78rem", color: "var(--adm-text)", flex: 1 }}>{d.name}</span>
              </div>
            ))}
          </div>
        );
      })()}

      {/* Quick-add dish modal */}
      {addingToCatId && (
        <div onClick={() => setAddingToCatId(null)} style={{ position: "fixed", inset: 0, zIndex: 200, background: "rgba(0,0,0,0.5)", display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
          <div onClick={e => e.stopPropagation()} style={{ background: "var(--adm-card, #fff)", borderRadius: 16, padding: "24px 20px", width: "100%", maxWidth: 360, boxShadow: "0 12px 40px rgba(0,0,0,0.2)" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16 }}>
              <h3 style={{ fontFamily: F, fontSize: "0.9rem", fontWeight: 700, color: "var(--adm-text)", margin: 0 }}>
                Agregar a {categories.find(c => c.id === addingToCatId)?.name}
              </h3>
              <button onClick={() => setAddingToCatId(null)} style={{ background: "none", border: "none", fontSize: "1.1rem", cursor: "pointer", color: "var(--adm-text3)", padding: 4 }}>✕</button>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <input
                ref={quickNameRef}
                value={quickName}
                onChange={e => setQuickName(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter" && quickName.trim()) quickAddDish(); }}
                placeholder="Nombre del producto"
                autoFocus
                style={{ padding: "10px 12px", background: "var(--adm-input, #f5f4f1)", border: "1px solid var(--adm-card-border)", borderRadius: 8, fontFamily: F, fontSize: "0.85rem", color: "var(--adm-text)", outline: "none" }}
              />
              <input
                value={quickPrice}
                onChange={e => setQuickPrice(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter" && quickName.trim()) quickAddDish(); }}
                placeholder="Precio (ej: 8900)"
                inputMode="numeric"
                style={{ padding: "10px 12px", background: "var(--adm-input, #f5f4f1)", border: "1px solid var(--adm-card-border)", borderRadius: 8, fontFamily: F, fontSize: "0.85rem", color: "var(--adm-text)", outline: "none" }}
              />
              <button
                onClick={quickAddDish}
                disabled={!quickName.trim() || quickSaving}
                style={{ padding: "10px 16px", borderRadius: 10, border: "none", background: quickName.trim() ? "#F4A623" : "var(--adm-card-border)", color: quickName.trim() ? "#fff" : "var(--adm-text3)", fontFamily: F, fontSize: "0.82rem", fontWeight: 700, cursor: quickName.trim() ? "pointer" : "default", opacity: quickSaving ? 0.6 : 1 }}
              >
                {quickSaving ? "Guardando..." : "+ Agregar"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
