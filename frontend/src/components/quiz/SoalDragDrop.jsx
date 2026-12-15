/**
 * SoalDragDrop — Student view for drag-and-drop ordering questions.
 * Siswa menyusun dulu, baru klik "Konfirmasi Jawaban" untuk submit.
 */
import { useState } from "react";
import {
  DndContext,
  closestCenter,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  verticalListSortingStrategy,
  useSortable,
  arrayMove,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, CheckCircle2 } from "lucide-react";
import { PilihanTeks, SoalGambar } from "../ui/SoalContent";

function SortableItem({ item, disabled }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({ id: item.id, disabled });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 50 : "auto",
    opacity: isDragging ? 0.85 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`flex items-center gap-3 px-4 py-3 rounded-xl border-2 bg-white dark:bg-slate-800
        transition-colors select-none
        ${isDragging
          ? "border-primary-400 shadow-lg"
          : "border-slate-200 dark:border-slate-600 hover:border-primary-200"
        }
        ${disabled ? "opacity-60 cursor-not-allowed" : "cursor-grab active:cursor-grabbing"}`}
      onCopy={(e) => e.preventDefault()}
      onCut={(e) => e.preventDefault()}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div {...attributes} {...listeners} className="text-slate-400 flex-shrink-0 touch-none">
        <GripVertical size={18} />
      </div>
      <div className="flex-1 min-w-0">
        {item.gambar_url && (
          <SoalGambar src={item.gambar_url} className="max-h-28 object-contain mb-1" />
        )}
        {item.teks && (
          <PilihanTeks teks={item.teks} />
        )}
      </div>
    </div>
  );
}

export default function SoalDragDrop({ soal, onJawab, disabled }) {
  const [items, setItems] = useState(() =>
    [...soal.langkah_drag_drop].sort(() => Math.random() - 0.5)
  );
  const [sudahDisusun, setSudahDisusun] = useState(false);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 150, tolerance: 5 } })
  );

  const handleDragEnd = ({ active, over }) => {
    if (!over || active.id === over.id) return;
    setItems((prev) => {
      const oldIdx = prev.findIndex((i) => i.id === active.id);
      const newIdx = prev.findIndex((i) => i.id === over.id);
      return arrayMove(prev, oldIdx, newIdx);
    });
    setSudahDisusun(true);
  };

  const handleKonfirmasi = () => {
    onJawab(JSON.stringify(items.map((i) => i.id)));
  };

  return (
    <div className="space-y-3">
      <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1">
        <GripVertical size={13} />
        Seret dan susun langkah-langkah ke urutan yang benar, lalu konfirmasi
      </p>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={handleDragEnd}
      >
        <SortableContext items={items.map((i) => i.id)} strategy={verticalListSortingStrategy}>
          {items.map((item) => (
            <SortableItem key={item.id} item={item} disabled={disabled} />
          ))}
        </SortableContext>
      </DndContext>

      {/* Tombol konfirmasi — hanya muncul setelah ada perubahan urutan */}
      {!disabled && (
        <button
          onClick={handleKonfirmasi}
          disabled={!sudahDisusun}
          className={`w-full py-2.5 rounded-xl text-sm font-medium transition-all flex items-center justify-center gap-2
            ${sudahDisusun
              ? "bg-primary-600 hover:bg-primary-700 text-white"
              : "bg-slate-100 dark:bg-slate-700 text-slate-400 cursor-not-allowed"
            }`}
        >
          <CheckCircle2 size={16} />
          {sudahDisusun ? "Konfirmasi Urutan Ini" : "Susun dulu sebelum konfirmasi"}
        </button>
      )}
    </div>
  );
}
