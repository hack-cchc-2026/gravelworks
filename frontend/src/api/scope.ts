import type { ApiClient, TakeoffScope } from './client';

/**
 * The same client, with every condition, shape, page and scale route bound to one scope (contract 03 §2): the editor
 * of planos mounted with it works on the conditions and the scales of a draft cubicación revision and never sees or
 * changes the manual takeoff or the sheet's scale (D9).
 */
export function scopedClient(api: ApiClient, scope: TakeoffScope): ApiClient {
  return {
    ...api,
    listPages: (projectId) => api.listPages(projectId, scope),
    getPage: (pageId) => api.getPage(pageId, scope),
    setPageScale: (pageId, request) => api.setPageScale(pageId, request, scope),
    clearPageScale: (pageId) => api.clearPageScale(pageId, scope),
    listConditions: (projectId) => api.listConditions(projectId, scope),
    createCondition: (projectId, input) => api.createCondition(projectId, input, scope),
    updateCondition: (conditionId, patch) => api.updateCondition(conditionId, patch, scope),
    deleteCondition: (conditionId) => api.deleteCondition(conditionId, scope),
    getTakeoff: (pageId) => api.getTakeoff(pageId, scope),
    shapesBatch: (pageId, request) => api.shapesBatch(pageId, request, scope),
  };
}
