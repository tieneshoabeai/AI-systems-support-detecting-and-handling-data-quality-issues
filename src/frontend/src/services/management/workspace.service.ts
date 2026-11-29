import type { ApiClient } from '../../types/api/api.types'
import type {
  postWorkspacesWorkspaceRequestBody,
  postWorkspacesByIdMemberRequestBody,
} from '../../types/services-type/workspaces'

type CreateWorkspaceBody = Pick<postWorkspacesWorkspaceRequestBody, 'name' | 'description'>

export function createWorkspaceService(api: ApiClient) {
  return {
    create({ name, description }: CreateWorkspaceBody) {
      return api.request<{ workspace: { id: string } }>({
        path: '/workspaces',
        method: 'POST',
        auth: 'session',
        requireBody: true,
        data: { name, description },
      })
    },
    addMember(workspaceId: string, body: postWorkspacesByIdMemberRequestBody) {
      return api.request<unknown>({
        path: `/workspaces/${workspaceId}/members`,
        method: 'POST',
        auth: 'session',
        data: body,
      })
    },
  }
}
