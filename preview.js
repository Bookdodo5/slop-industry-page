// A preview is metadata attached to the current Ready review, never evidence of approval or publication.
export function previewOf(value) {
  if (typeof value !== "string") return null;
  const path = value.trim();
  if (/^media\/[A-Za-z0-9._\/-]+\.mp4$/i.test(path) && !path.split("/").some(part => !part || part === "." || part === "..")) return { type: "media", path };
  try {
    const url = new URL(path);
    if (url.protocol === "https:" && ["chatgpt.com", "chat.openai.com"].includes(url.hostname) && !url.username && !url.password && !url.port) return { type: "library", url: url.href };
  } catch { /* No valid owner-private preview address. */ }
  return null;
}

export function reviewPreview(video, news) {
  if ((news.step ?? video.step) !== "Ready") return "";
  if (Object.hasOwn(news, "preview")) return previewOf(news.preview) ? news.preview.trim() : "";
  // An explicit new Ready step or changed revision must not inherit an obsolete artifact.
  if (news.step || (news.ver !== undefined && String(news.ver) !== String(video.version ?? ""))) return "";
  return video.preview ?? "";
}

export const readyReviews = videos => videos.filter(video => video.step === "Ready");

// Review source is the specific Ready status record, not a title or a mutable filename.
export const reviewTime = value => {
  const match = /^(\d{4}-\d\d-\d\d)[T, ]+?(\d\d:\d\d)(:\d\d(?:\.\d+)?)?/.exec(String(value));
  return match ? Date.parse(`${match[1]}T${match[2]}${match[3] ?? ":00"}+07:00`) || 0 : 0;
};
export const matchesReview = (video, news) => !news.review || (
  ["Approved", "Fixing"].includes(news.step) && video.step === "Ready" && Boolean(video.reviewSource && video.version && previewOf(video.preview)) &&
  news.review.source === video.reviewSource && news.review.version === video.version && news.review.preview === video.preview &&
  (news.review.qc === undefined || news.review.qc === video.qcId)
);
export function reviewState(video, news, source) {
  const preview = reviewPreview(video, news);
  const version = String(news.ver ?? (news.step ? "" : video.version ?? ""));
  const ready = (news.step ?? video.step) === "Ready";
  const changed = news.step || Object.hasOwn(news, "preview") || Object.hasOwn(news, "qc") || version !== video.version;
  const qcId = ready ? String(news.qc ?? ((news.step || version !== video.version || Object.hasOwn(news, "preview")) ? "" : video.qcId ?? "")) : "";
  return { preview, version, qcId, reviewSource: ready && preview && version ? (changed ? source : video.reviewSource) : "" };
}
export const reviewIdentity = video => ({ source: video.reviewSource, version: video.version, preview: video.preview, qc: video.qcId, ...(video.qcSha ? { qcSha: video.qcSha } : {}) });
export const canReview = video => video.step === "Ready" && video.qcPass === true && Boolean(video.reviewSource && video.version && video.qcId && previewOf(video.preview));
