export { guessLinkKind, parseDriveFileId } from './validate'

export function driveDownloadUrl(id: string): string {
  return `https://drive.usercontent.google.com/download?id=${encodeURIComponent(id)}&export=download&confirm=t`
}
