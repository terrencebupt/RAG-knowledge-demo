// 静态示例。使用保留域名，文档渲染及复制不读取系统配置或发起请求。
export const origin = 'https://ais.example.invalid'
export const endpoint = '/openapi/paas/v1/knowledge/retrieval'
export const dify = origin + '/openapi/paas/dify/v1'
export const sections = [
  ['intro', 'AIS 开放接口文档'],
  ['retrieval', '知识检索'],
  ['dify', '知识库接入 Dify'],
  ['binding', '绑定知识库 API', 'dify'],
  ['create', '创建知识库', 'dify'],
  ['recall', '检索召回测试', 'dify'],
  ['errors', '错误编码'],
  ['http', 'HTTP 状态码', 'errors'],
  ['codes', '业务编码', 'errors'],
] as const
export const request = {
  mode: 'keyword',
  knowledgeScope: 'all',
  q: '如何学习 Git',
  rrf: true,
  containerId: ['sample-library'],
  rerank: true,
  rerankerModel: 'bge-reranker-v2-m3',
  top_k: 50,
  score_threshold: 0,
}
export const fields: Record<keyof typeof request, string> = {
  mode: '匹配方式。keyword 为关键词，vector 为向量，hybrid 为混合检索。',
  knowledgeScope: '检索范围。all 覆盖当前身份能访问的知识库。',
  q: '用户提出的问题或要匹配的关键词。',
  rrf: '开启后，按倒数排名融合多路检索的候选结果。',
  containerId: '要检索的知识库编码列表。限定范围时填入目标库 ID。',
  rerank: '是否对初步召回的切片重新排序。',
  rerankerModel: '重排使用的模型名称。启用重排时检查模型是否可用。',
  top_k: '最多返回多少条候选切片。',
  score_threshold: '最低匹配分值。提高阈值可减少低相关结果。',
}
const hit = {
  containerId: 'sample-library',
  containerPkId: '27',
  containerName: '版本管理入门',
  dataSetId: 'sample-doc',
  dataSetPkId: '110',
  dataSetName: '如何学习 Git',
  page: 1,
  content: '先在本地练习提交，再用分支管理独立改动。',
  suffix: 'txt',
  chunkIds: ['sample-chunk'],
  index: 0,
  score: 0.91,
  category: 'QUESTION',
  dataSetUrl: 'NONE',
}
export function response(scenario: string) {
  if (scenario === '无权限') return { status: 403, message: '无权限', data: null }
  return {
    code: 8200,
    message: 'SUCCESS',
    data: { references: [], paragraphs: scenario === '成功' ? [hit] : [] },
  }
}
export const httpCodes = [
  [200, 'SUCCESS', '请求已处理，继续查看响应体中的 code。'],
  [401, 'AccessDenied', '认证失败，请核对 API Key 及认证头格式。'],
  [400, 'InvalidParameter', '参数缺失或格式错误，请逐项核对请求。'],
  [413, 'RequestTooLarge', '请求体过大，请缩小本次提交的内容。'],
  [429, 'RateQuotaLimit', '调用频率超限，降低频率后重试。'],
  [429, 'InsufficientAccountBalance', '可用余额不足，请核对账户额度。'],
  [500, 'InternalError', '服务发生内部错误，请记录发生时间并联系管理员。'],
] as const
// 保留部署页中的状态拼写和同码异义，不能用 code 作为唯一键。
export const businessCodes = [
  [8200, 'SUCCESS', '本次业务操作已完成。'],
  [8401, 'METHOD_NOT_ALLOWED', '请求方法不受支持，核对 GET 或 POST。'],
  [8402, 'REQUEST_PARAMS_NOT_VALID', '参数校验未通过，检查字段类型和取值。'],
  [8403, 'AUTHENTICATION_FAILED', '身份校验失败，检查凭证及授权范围。'],
  [8404, 'NOT_FOUND_RESOURCE', '找不到目标资源，核对知识库和文档 ID。'],
  [8405, 'DATA_REQUIRED_NOT_FOUNT', '缺少执行此操作所需的数据。'],
  [8409, 'DATA_REQUIRED_ERROR', '依赖数据异常，请检查其状态。'],
  [8406, 'REQUEST_TIME_EXPIRES_TIMEOUT', '请求时间戳已超时，请核对时钟。'],
  [8407, 'REQUEST_INVALID', '请求无效，请检查请求格式。'],
  [8408, 'REQUEST_EXPIRED', '请求已过期，请重新生成请求。'],
  [8410, 'DUPLICATION_OPERATION', '检测到重复操作，请先核对上次结果。'],
  [8407, 'CAN_NOT_DELETE', '当前状态不支持删除，请核对资源依赖。'],
  [8302, 'NOT_LOGIN', '尚未登录或登录已经失效。'],
  [8500, 'INTERNAL_SERVER_ERROR', '内部处理异常，请联系服务管理员。'],
] as const
