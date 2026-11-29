import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { Link } from 'react-router'
import { AuthenticatedWorkbenchEntry as WorkbenchEntry } from '../support/authenticated-workbench-entry'
import { legacyManagementRedirect, universePath } from '../../services/navigation/legacy-workbench-route'
import { previewMockStore } from '../support/management-mock-store'
import { ManagementLoadingContext } from '../../hooks/management/management-loading-context'
import 'fake-indexeddb/auto'
import { File as NodeFile } from 'node:buffer'
import { UploadDraftDatabase } from '../../repositories/datasets/upload-draft.database'
import { createUploadDraftRepository } from '../../repositories/datasets/upload-draft.repository'

vi.mock('../../views/management/home/home.view', () => ({ HomePreviewView: () => <><p>frame home</p><Link to="/management/projects">Projects</Link><Link to="/processing/projects/prj-sales/upload">Processing</Link></> }))
vi.mock('../../views/management/workspaces/workspaces.view', () => ({ WorkspacesPreviewView: ({ workspaceId }: { workspaceId?: string }) => <p>{workspaceId ? `frame workspace ${workspaceId}` : 'frame workspaces'}</p> }))
vi.mock('../../views/management/projects/projects.view', () => ({ ProjectsPreviewView: () => <p>frame projects</p> }))
vi.mock('../../views/processing/project/project-workspace.view', () => ({ ProjectWorkspaceView: ({ projectId }: { projectId: string }) => <p>{`frame project ${projectId}`}</p> }))
vi.mock('../../views/management/notifications/notifications.view', () => ({ NotificationsPreviewView: ({ notificationId }: { notificationId: string | null }) => <p>{notificationId ? `frame notification ${notificationId}` : 'frame notifications'}</p> }))
vi.mock('../../views/management/settings/settings.view', () => ({ SettingsPreviewView: ({ section }: { section: string | null }) => <p>{section ? `frame settings ${section}` : 'frame settings'}</p> }))

const openUrl = (url: string): void => { window.history.replaceState({}, '', url) }
// These tests verify routing, not module transform speed. Load lazy views before
// assertions so a cold Vite transform cannot consume Testing Library's wait window.
beforeAll(async () => {
  await Promise.all([import('../../views/application/application-frame'), import('../../views/management/management-area'), import('../../views/processing/processing.view')])
})
beforeEach(() => { previewMockStore.reset(); window.localStorage.clear(); openUrl('/') })
afterEach(() => { cleanup(); openUrl('/') })

it.each([
  ['/management', 'frame home'],
  ['/management/workspaces', 'frame workspaces'],
  ['/management/workspaces/ws-acme', 'frame workspace ws-acme'],
  ['/management/projects', 'frame projects'],
  ['/processing/projects/prj-sales', 'frame project prj-sales'],
  ['/management/notifications/nt-02', 'frame notification nt-02'],
  ['/management/settings/sessions', 'frame settings sessions'],
])('opens %s directly and after remount', async (url, text) => {
  openUrl(url)
  const mounted = render(<WorkbenchEntry />)
  expect(await screen.findByText(text)).toBeDefined()
  expect(window.location.hash).toBe('')
  mounted.unmount()
  render(<WorkbenchEntry />)
  expect(await screen.findByText(text)).toBeDefined()
})

it.each([
  ['/preview/home#/preview/projects/ws-acme/prj-sales', '/processing/projects/prj-sales', 'frame project prj-sales'],
  ['/#/preview/workspaces/ws-acme', '/management/workspaces/ws-acme', 'frame workspace ws-acme'],
  ['/preview/projects/ws-acme', '/management/projects?workspace=ws-acme', 'frame projects'],
  ['/preview/settings/color', '/management/settings/color', 'frame settings color'],
])('migrates old URL %s without keeping its hash', async (url, destination, text) => {
  openUrl(url)
  render(<WorkbenchEntry />)
  expect(await screen.findByText(text)).toBeDefined()
  expect(`${window.location.pathname}${window.location.search}`).toBe(destination)
  expect(window.location.hash).toBe('')
})

it.each(['/management/unknown', '/management/settings/unknown', '/management/projects/prj-sales', '/management/projects/missing', '/management/workspaces/missing', '/processing/projects/missing', '/processing/projects/missing/upload', '/processing/projects/prj-sales/unknown'])('shows a missing resource/page for %s', async url => {
  openUrl(url)
  render(<WorkbenchEntry />)
  expect(await screen.findByText('404')).toBeDefined()
})

it('opens and closes the shared project wizard without navigating away from Processing', async () => {
  openUrl('/processing')
  render(<WorkbenchEntry />)
  expect(await screen.findByRole('heading', { name: /Khám phá.*vũ trụ dữ liệu/ })).toBeDefined()
  expect(screen.getByRole('heading', { name: 'Projects gần đây' })).toBeDefined()
  expect(screen.queryByRole('list', { name: 'Các bước xử lý dữ liệu' })).toBeNull()
  const createButton = screen.getByRole('button', { name: 'Tạo Project' })
  const historyLength = window.history.length
  fireEvent.click(createButton)
  expect(await screen.findByRole('dialog', { name: 'Tạo Project' })).toBeDefined()
  expect(window.location.pathname).toBe('/processing')
  expect(screen.getByRole('heading', { name: 'Projects gần đây' })).toBeDefined()
  fireEvent.click(screen.getByRole('button', { name: 'Đóng hộp thoại' }))
  expect(await screen.findByRole('heading', { name: /Khám phá.*vũ trụ dữ liệu/ })).toBeDefined()
  expect(window.location.pathname).toBe('/processing')
  expect(window.history.length).toBe(historyLength)
  expect(document.activeElement).toBe(createButton)
})

it('opens the workspace selector on Processing from a legacy creation URL', async () => {
  openUrl('/processing/new')
  render(<WorkbenchEntry />)

  const selector = await screen.findByRole('button', { name: 'Workspace' })
  expect(window.location.pathname).toBe('/processing')
  expect(selector.textContent).toContain('Chọn Workspace')
  fireEvent.click(selector)
  expect(screen.getByRole('menuitem', { name: 'Tạo Workspace' })).toBeDefined()
})

it('shows the workspace loading state inside the dialog before showing the selector', async () => {
  openUrl('/processing')
  const { rerender } = render(<ManagementLoadingContext.Provider value={{ phase: 'loading' }}>
    <WorkbenchEntry />
  </ManagementLoadingContext.Provider>)
  fireEvent.click(await screen.findByRole('button', { name: 'Tạo Project' }))

  const dialog = within(await screen.findByRole('dialog', { name: 'Tạo Project' }))
  expect(dialog.getByRole('status', { name: 'Đang tải danh sách Workspace' })).toBeDefined()
  expect(dialog.queryByRole('button', { name: 'Workspace' })).toBeNull()

  rerender(<ManagementLoadingContext.Provider value={null}><WorkbenchEntry /></ManagementLoadingContext.Provider>)
  expect(await screen.findByRole('button', { name: 'Workspace' })).toBeDefined()
  expect(window.location.pathname).toBe('/processing')
})

it('restores the CSV from IndexedDB after reopening Processing', async () => {
  const database = new UploadDraftDatabase(`processing-wizard-${crypto.randomUUID()}`)
  const uploadDrafts = createUploadDraftRepository({
    db: database,
    access: {
      read: () => ({ accountId: 'routing-test', generation: 1, expiresAtMs: 4_000_000_000_000 }),
      subscribe: () => () => {},
    },
  })
  vi.stubGlobal('File', NodeFile)
  try {
    openUrl('/processing')
    const mounted = render(<WorkbenchEntry uploadDrafts={uploadDrafts} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Tạo Project' }))
    const wizard = within(await screen.findByRole('dialog', { name: 'Tạo Project' }))
    fireEvent.click(wizard.getByRole('button', { name: 'Workspace' }))
    const workspace = previewMockStore.getState().workspaces.find(item => item.canManage !== false)
    if (!workspace) throw new Error('Expected a manageable workspace in the routing fixture.')
    fireEvent.click(wizard.getByRole('menuitemradio', { name: workspace.name }))
    fireEvent.change(wizard.getByRole('textbox', { name: 'Tên Project' }), { target: { value: 'Revenue review' } })
    fireEvent.click(wizard.getByRole('button', { name: 'Tiếp theo' }))

    const file = new File(['id,amount\n1,25\n2,40'], 'revenue.csv', { type: 'text/csv' })
    fireEvent.change(wizard.getByLabelText('Chọn tập dữ liệu CSV'), { target: { files: [file] } })
    expect(await wizard.findByText(/File đã lưu bản nháp/)).toBeDefined()
    expect(window.location.pathname).toBe('/processing')

    mounted.unmount()
    database.close()
    await database.open()
    render(<WorkbenchEntry uploadDrafts={uploadDrafts} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Tạo Project' }))
    const resumed = within(await screen.findByRole('dialog', { name: 'Tạo Project' }))
    expect(await resumed.findByText(/Revenue review · revenue\.csv/)).toBeDefined()
    fireEvent.click(resumed.getByRole('button', { name: 'Khôi phục' }))

    expect(await resumed.findByText(/revenue\.csv \(/)).toBeDefined()
    expect(resumed.getByText('CSV · phân tách bằng Dấu phẩy')).toBeDefined()
    expect(window.location.pathname).toBe('/processing')
  } finally {
    cleanup()
    vi.unstubAllGlobals()
    await database.delete()
  }
})

it.each(['upload', 'analysis', 'review', 'results'])('redirects old step %s to the existing project page', async step => {
  openUrl(`/processing/projects/prj-sales/${step}`)
  render(<WorkbenchEntry />)
  expect(await screen.findByText('frame project prj-sales')).toBeDefined()
  expect(window.location.pathname).toBe('/processing/projects/prj-sales')
})

it('keeps navigation in browser history for Back and Forward', async () => {
  openUrl('/management')
  render(<WorkbenchEntry />)
  fireEvent.click(await screen.findByRole('link', { name: 'Projects' }))
  expect(await screen.findByText('frame projects')).toBeDefined()
  act(() => window.history.back())
  await waitFor(() => expect(screen.getByText('frame home')).toBeDefined())
  act(() => window.history.forward())
  await waitFor(() => expect(screen.getByText('frame projects')).toBeDefined())
})

it('restores workspace scope from query and clears it for all projects', async () => {
  openUrl('/management/projects?workspace=ws-marketing')
  const mounted = render(<WorkbenchEntry />)
  await screen.findByText('frame projects')
  expect(previewMockStore.getState().selection.workspaceId).toBe('ws-marketing')
  mounted.unmount()
  openUrl('/management/projects')
  render(<WorkbenchEntry />)
  await screen.findByText('frame projects')
  expect(previewMockStore.getState().selection.workspaceId).toBe('')
})

it('does not migrate the existing 3D path or unrelated anchors', () => {
  expect(legacyManagementRedirect(universePath, '#project=prj-sales')).toBeNull()
  expect(legacyManagementRedirect('/auth/login', '#section-2')).toBeNull()
})

it('redirects a trailing-slash step URL to the existing project', async () => {
  openUrl('/processing/projects/prj-sales/upload/')
  render(<WorkbenchEntry />)
  expect(await screen.findByText('frame project prj-sales')).toBeDefined()
  expect(window.location.pathname).toBe('/processing/projects/prj-sales')
})

it('shares the same project data when navigating between management and processing', async () => {
  await previewMockStore.rename('project', 'prj-sales', 'Project đã đổi tên')
  openUrl('/processing')
  render(<WorkbenchEntry />)
  fireEvent.click(await screen.findByText('Project đã đổi tên', { selector: '.row-name' }))
  expect(await screen.findByText('frame project prj-sales')).toBeDefined()
  expect(previewMockStore.getState().projects.find(project => project.id === 'prj-sales')?.name).toBe('Project đã đổi tên')
})
