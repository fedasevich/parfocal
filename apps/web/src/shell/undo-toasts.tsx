import { UndoToastHost } from "@parfocal/ui/components/undo-toast-host";
import { createUndoToaster, type ToastOffer } from "@parfocal/ui/lib/undo-toaster";

const undoToaster = createUndoToaster();

export function showUndoToast(offer: ToastOffer): number {
  return undoToaster.show(offer);
}

export function dismissUndoToast(id: number): void {
  undoToaster.dismiss(id);
}

export function UndoToasts() {
  return <UndoToastHost toaster={undoToaster} />;
}
