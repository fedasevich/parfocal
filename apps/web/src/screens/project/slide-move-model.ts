export const reasonMin = 10;
export const reasonMax = 500;

export const outsideTarget = "outside";

export const slideDragType = "application/x-parfocal-slide";

export type FolderChoice = { id: string; name: string };

export type MovedSlide = {
  id: string;
  title: string;
  fromFolderId: string | null;
  fromName: string | null;
};

export const moveTitle = (filed: boolean) =>
  filed ? "Move to another folder" : "File into a folder";

export const targetChoices = (folders: FolderChoice[], currentId: string | null) =>
  folders.filter((item) => item.id !== currentId);

export const folderIdOfTarget = (target: string): string | null =>
  target === outsideTarget ? null : target;

export const moveErrors = (folderId: string, reason: string): string[] => {
  const errors: string[] = [];
  if (folderId === "") errors.push("Pick the folder.");
  const length = reason.trim().length;
  if (length < reasonMin) errors.push(`Give a reason of at least ${reasonMin} characters.`);
  if (length > reasonMax) errors.push(`Keep the reason within ${reasonMax} characters.`);
  return errors;
};

export const canDrop = (slideFolderId: string | null, targetFolderId: string | null) =>
  slideFolderId !== targetFolderId;

export const dragReason = (targetName: string | null) =>
  targetName === null
    ? "Dragged out of its folder on the Slides tab"
    : `Dragged to folder ${targetName} on the Slides tab`;

export const undoReason = (fromName: string | null) =>
  fromName === null
    ? "Undid a move, back outside any folder"
    : `Undid a move, back to folder ${fromName}`;
