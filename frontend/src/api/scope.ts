import type { ApiClient, TakeoffScope } from './client';

/**
 * The same client, with every condition and shape route bound to one scope (contract 03 §2): the editor of planos
 * mounted with it works on the conditions of a draft cubicación revision and never sees the manual takeoff.
 */
export function scopedClient(api: ApiClient, scope: TakeoffScope): ApiClient {
  return {
    ...api,
    listConditions: (projectId) => api.listConditions(projectId, scope),
    createCondition: (projectId, input) => api.createCondition(projectId, input, scope),
    updateCondition: (conditionId, patch) => api.updateCondition(conditionId, patch, scope),
    deleteCondition: (conditionId) => api.deleteCondition(conditionId, scope),
    getTakeoff: (pageId) => api.getTakeoff(pageId, scope),
    shapesBatch: (pageId, request) => api.shapesBatch(pageId, request, scope),
  };
}
