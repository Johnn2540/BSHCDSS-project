// Page-specific schema.org data. Each builder returns a function that buildPageSeo calls with
// { origin, canonical, webpageId, organizationId, publicUrl, image }; the result may contain:
//   type      schema.org type(s) replacing the page's default
//   webpage   extra properties for the page node
//   nodes     extra nodes for the graph
// Only describe what visitors can see on the same page.

const { noticePath } = require('./notices');

const clean = (value) => String(value || '').replace(/\s+/g, ' ').trim();
const iso = (value) => new Date(value).toISOString();

// ISO 8601 duration, e.g. 95 seconds -> PT1M35S
function isoDuration(value) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null;
  const seconds = Math.max(1, Math.floor(value));
  const [h, m, s] = [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60];
  return `PT${h ? `${h}H` : ''}${m ? `${m}M` : ''}${s ? `${s}S` : ''}`;
}

const itemList = (items) => ({
  '@type': 'ItemList',
  itemListElement: items.map((item, index) => ({ '@type': 'ListItem', position: index + 1, ...item })),
});

function modifiedAt(notice) {
  return iso(Math.max(new Date(notice.publishedAt).getTime(), new Date(notice.updatedAt || notice.publishedAt).getTime()));
}

function articleData(notice) {
  return ({ canonical, webpageId, organizationId, image }) => {
    const articleId = `${canonical}#article`;
    return {
      webpage: { mainEntity: { '@id': articleId } },
      nodes: [{
        '@type': 'NewsArticle', '@id': articleId, headline: clean(notice.title),
        articleBody: String(notice.body || '').trim(),
        datePublished: iso(notice.publishedAt), dateModified: modifiedAt(notice), inLanguage: 'en',
        ...(image ? { image } : {}),
        mainEntityOfPage: { '@id': webpageId },
        author: { '@id': organizationId }, publisher: { '@id': organizationId },
      }],
    };
  };
}

function noticeListData(notices) {
  return ({ origin }) => (notices.length ? {
    webpage: { mainEntity: itemList(notices.map((n) => ({ url: origin + noticePath(n), name: clean(n.title) }))) },
  } : {});
}

// Names, positions, institutions and photos only: contact details are left out of machine-readable data.
function teamData(members) {
  return ({ publicUrl, origin }) => (members.length ? {
    webpage: {
      mainEntity: itemList(members.map((m) => {
        const image = publicUrl(m.photoUrl, origin);
        return { item: {
          '@type': 'Person', name: clean(m.name), jobTitle: clean(m.title),
          ...(m.institution ? { affiliation: { '@type': 'Organization', name: clean(m.institution) } } : {}),
          ...(image ? { image } : {}),
        } };
      })),
    },
  } : {});
}

// `videos` come from presentVideo(). Search engines require a thumbnail, so videos without one are skipped.
function videoData(videos) {
  return ({ publicUrl, origin }) => ({
    nodes: videos.filter((v) => v.thumbnailUrl && v.createdAt).map((v) => {
      const duration = isoDuration(v.duration);
      return {
        '@type': 'VideoObject', name: clean(v.title), description: clean(v.description || v.title),
        thumbnailUrl: publicUrl(v.thumbnailUrl, origin), uploadDate: iso(v.createdAt),
        ...(v.isNative ? { contentUrl: v.videoUrl } : { embedUrl: v.embedUrl }),
        ...(duration ? { duration } : {}),
      };
    }),
  });
}

function faqData(faqs, pageType) {
  return () => (faqs.length ? {
    type: [pageType, 'FAQPage'],
    webpage: {
      mainEntity: faqs.map((faq) => ({
        '@type': 'Question', name: clean(faq.label), acceptedAnswer: { '@type': 'Answer', text: clean(faq.value) },
      })),
    },
  } : {});
}

module.exports = { articleData, noticeListData, teamData, videoData, faqData, isoDuration, modifiedAt };
