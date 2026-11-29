import { useCallback, useEffect, useMemo, useState } from 'react'
import { useAuth } from '../auth/use-auth'
import type { SaveUploadDraft, UploadDraft, UploadDraftPort } from '../../types'

type Options = { kind?: 'project-upload' | 'project-wizard'; projectId?: string }
type DraftList = { repository: UploadDraftPort; accountId: string | null; rows: UploadDraft[]; error: string | null }
const emptyDrafts: UploadDraft[] = []

const toFile = (draft: UploadDraft, blob: Blob) => new File([blob], draft.fileName, {
  type: draft.mimeType,
  lastModified: draft.lastModified,
})

export function useUploadDraft(options: Options = {}) {
  const { uploadDrafts, snapshot: { accountId } } = useAuth()
  const [list, setList] = useState<DraftList | null>(null)
  const current = list?.repository === uploadDrafts && list?.accountId === accountId ? list : null
  const allDrafts = current?.rows ?? emptyDrafts
  const error = current?.error ?? null

  const refresh = useCallback(async () => {
    if (!uploadDrafts) return emptyDrafts
    try {
      const rows = await uploadDrafts.list()
      setList({ repository: uploadDrafts, accountId, rows, error: null })
      return rows
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : 'Không đọc được bản nháp upload.'
      setList({ repository: uploadDrafts, accountId, rows: emptyDrafts, error: message })
      return emptyDrafts
    }
  }, [uploadDrafts, accountId])

  useEffect(() => {
    const controller = new AbortController()
    queueMicrotask(() => { if (!controller.signal.aborted) void refresh() })
    return () => controller.abort()
  }, [refresh])

  const drafts = useMemo(() => allDrafts.filter(draft => {
    if (options.projectId && draft.projectId !== options.projectId) return false
    if (options.kind === 'project-upload') return draft.kind !== 'project-wizard'
    if (options.kind === 'project-wizard') return draft.kind === 'project-wizard'
    return true
  }).sort((left, right) => right.createdAtMs - left.createdAtMs), [allDrafts, options.kind, options.projectId])

  const withDrafts = useCallback(async <T,>(work: (repository: UploadDraftPort) => Promise<T>) => {
    if (!uploadDrafts) throw new Error('Kho bản nháp upload chưa sẵn sàng.')
    const result = await work(uploadDrafts)
    await refresh()
    return result
  }, [refresh, uploadDrafts])

  const save = useCallback((input: SaveUploadDraft) => withDrafts(repository => repository.save(input)), [withDrafts])
  const restoreFile = useCallback(async (id: string) => withDrafts(async repository => {
    const draft = (await repository.list()).find(item => item.id === id)
    if (!draft) throw new Error('Không tìm thấy bản nháp trong tài khoản hiện tại.')
    return toFile(draft, await repository.readFile(id))
  }), [withDrafts])
  const remove = useCallback((id: string) => withDrafts(repository => repository.remove(id)), [withDrafts])
  const updateWizardMetadata = useCallback((id: string, input: Pick<SaveUploadDraft, 'workspaceId' | 'projectName' | 'projectDescription' | 'selectedMembers'>) =>
    withDrafts(repository => repository.updateWizardMetadata(id, input)), [withDrafts])
  const attachToProject = useCallback((id: string, projectId: string) =>
    withDrafts(repository => repository.attachToProject(id, projectId)), [withDrafts])
  const markQueued = useCallback((id: string, queueId: string) =>
    withDrafts(repository => repository.markQueued(id, queueId)), [withDrafts])
  const markUploadStarted = useCallback((id: string) =>
    withDrafts(repository => repository.markUploadStarted(id)), [withDrafts])
  const markUploadAcknowledged = useCallback((id: string) =>
    withDrafts(repository => repository.markUploadAcknowledged(id)), [withDrafts])
  const confirmUploaded = useCallback((id: string, confirmation: Parameters<UploadDraftPort['confirmUploaded']>[1]) =>
    withDrafts(repository => repository.confirmUploaded(id, confirmation)), [withDrafts])

  return {
    drafts, allDrafts, error, refresh, save, restoreFile, remove,
    updateWizardMetadata, attachToProject, markQueued, markUploadStarted,
    markUploadAcknowledged, confirmUploaded,
  }
}
