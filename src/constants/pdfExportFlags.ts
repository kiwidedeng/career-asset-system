/**
 * PDF 内数字加粗：开启后每条文案会拆成多个嵌套 Text，主线程生成 PDF 时成本显著上升。
 * 与 ResumePDFDocument 共用此开关，避免在页面侧静态 import 该组件。
 */
export const ENABLE_PDF_NUMBER_BOLD = false
