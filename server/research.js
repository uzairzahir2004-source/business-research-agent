const SEARCH_TIMEOUT_MS = 12000;

function cleanText(value = '') {
  return value.replace(/<[^>]*>/g, ' ').replace(/&amp;/gi, '&').replace(/&#39;|&apos;/gi, "'")
    .replace(/&quot;/gi, '"').replace(/\s+/g, ' ').trim();
}

function decodeXml(value = '') {
  return value.replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&amp;/gi, '&').replace(/&#39;|&apos;/gi, "'").replace(/&quot;/gi, '"');
}

function isUrl(value) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol);
  } catch {
    return false;
  }
}

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SEARCH_TIMEOUT_MS);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function searchTavily(company) {
  const key = process.env.TAVILY_API_KEY;
  if (!key) return null;
  const response = await fetchWithTimeout('https://api.tavily.com/search', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ api_key: key, query: `${company} company official website products customers`, search_depth: 'advanced', max_results: 8 }),
  });
  if (!response.ok) throw new Error(`Tavily returned ${response.status}`);
  const data = await response.json();
  return (data.results || []).map((item) => ({
    title: cleanText(item.title),
    url: item.url,
    description: cleanText(item.content),
  })).filter((item) => isUrl(item.url));
}

async function searchSerper(company) {
  const key = process.env.SERPER_API_KEY;
  if (!key) return null;
  const response = await fetchWithTimeout('https://google.serper.dev/search', {
    method: 'POST',
    headers: { 'X-API-KEY': key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ q: `${company} official company products customers`, num: 8 }),
  });
  if (!response.ok) throw new Error(`Serper returned ${response.status}`);
  const data = await response.json();
  return (data.organic || []).map((item) => ({
    title: cleanText(item.title),
    url: item.link,
    description: cleanText(item.snippet),
  })).filter((item) => isUrl(item.url));
}

async function searchBingRss(company) {
  const response = await fetchWithTimeout(`https://www.bing.com/search?format=rss&q=${encodeURIComponent(`${company} official company products services`)}`);
  if (!response.ok) throw new Error(`Public search returned ${response.status}`);
  const xml = await response.text();
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)].slice(0, 10).map((match) => {
    const block = match[1];
    const tag = (name) => block.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)<\\/${name}>`, 'i'))?.[1] || '';
    return {
      title: cleanText(decodeXml(tag('title'))),
      url: cleanText(decodeXml(tag('link'))),
      description: cleanText(decodeXml(tag('description'))),
    };
  }).filter((item) => isUrl(item.url));
  return items;
}

async function searchSources(company) {
  try {
    const providerResults = await searchTavily(company);
    if (providerResults) return { provider: 'Tavily', sources: providerResults };
  } catch (error) {
    console.warn('[research] Tavily search failed:', error.message);
  }
  try {
    const providerResults = await searchSerper(company);
    if (providerResults) return { provider: 'Serper', sources: providerResults };
  } catch (error) {
    console.warn('[research] Serper search failed:', error.message);
  }
  try {
    const sources = await searchBingRss(company);
    return { provider: 'Bing public search', sources };
  } catch (error) {
    console.warn('[research] Public search failed:', error.message);
    return { provider: 'Unavailable', sources: [] };
  }
}

function uniqueSources(sources) {
  const seen = new Set();
  return sources.filter((source) => {
    try {
      const parsed = new URL(source.url);
      const key = parsed.hostname.replace(/^www\./, '') + parsed.pathname;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    } catch {
      return false;
    }
  }).slice(0, 8);
}

async function inspectHomepage(sources, company) {
  const likely = sources.find((source) => {
    const host = new URL(source.url).hostname.toLowerCase();
    const name = company.toLowerCase().replace(/[^a-z0-9]/g, '');
    return host.includes(name) || source.title.toLowerCase().includes(company.toLowerCase());
  }) || sources[0];
  if (!likely) return null;
  try {
    const response = await fetchWithTimeout(likely.url, { headers: { 'User-Agent': 'BusinessResearchAgent/1.0' } });
    if (!response.ok) return null;
    const html = await response.text();
    const meta = (name) => html.match(new RegExp(`<meta[^>]+(?:name|property)=["'](?:${name})["'][^>]+content=["']([^"']+)`, 'i'))?.[1]
      || html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:name|property)=["'](?:${name})["']`, 'i'))?.[1];
    const title = cleanText(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || likely.title);
    const description = cleanText(meta('description') || meta('og:description') || likely.description);
    return { url: likely.url, title, description };
  } catch {
    return null;
  }
}

function publisherFor(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'Unknown publisher';
  }
}

function growthIdeas(company, industry) {
  return [
    {
      opportunity: 'Strengthen owned demand generation',
      action: `Build a focused ${company} resource hub around high-intent customer questions and convert visitors with clear calls to action.`,
      benefit: 'Improves organic discoverability and creates a repeatable path from research to inquiry.',
      implementation: 'Prioritize three customer topics, publish concise pages, add lead capture, and track qualified conversions monthly.',
    },
    {
      opportunity: `Create a sharper ${industry || 'market'} customer segment`,
      action: 'Develop targeted offers or landing pages for the strongest adjacent customer segment, based on sales and customer evidence.',
      benefit: 'Can increase relevance, conversion rates, and marketing efficiency.',
      implementation: 'Interview recent customers, segment needs, test two messages, and compare qualified lead and close rates.',
    },
    {
      opportunity: 'Build trust through proof',
      action: 'Create a verified proof library of case studies, process details, product demonstrations, and customer outcomes.',
      benefit: 'Reduces purchase uncertainty and strengthens sales and referral conversations.',
      implementation: 'Collect permissioned evidence, publish 2-3 proof assets, and place them across high-intent pages.',
    },
  ];
}

export async function generateResearch(companyName) {
  const company = companyName.trim().replace(/\s+/g, ' ').slice(0, 120);
  if (!company) throw new Error('Company name is required');

  const { provider, sources: rawSources } = await searchSources(company);
  const sources = uniqueSources(rawSources);
  const homepage = await inspectHomepage(sources, company);
  const combinedDescription = [homepage?.description, ...sources.map((source) => source.description)].filter(Boolean).join(' ');
  const industry = inferIndustry(combinedDescription);
  const socialProfiles = [...new Set(sources.map((source) => source.url).filter((url) => {
    const host = new URL(url).hostname.replace(/^www\./, '');
    return /(linkedin\.com|facebook\.com|instagram\.com|x\.com|twitter\.com|youtube\.com)/.test(host);
  }))];
  const website = homepage?.url || sources.find((source) => !/(linkedin\.com|facebook\.com|instagram\.com|x\.com|twitter\.com|youtube\.com)/.test(new URL(source.url).hostname))?.url || null;
  const normalizedSources = sources.map((source, index) => ({
    id: index + 1,
    title: source.title || publisherFor(source.url),
    publisher: publisherFor(source.url),
    url: source.url,
    description: source.description || '',
  }));

  const verified = normalizedSources.length > 0;
  return {
    company,
    generatedAt: new Date().toISOString(),
    provider,
    verified,
    overview: {
      industry: industry || 'Industry not clearly identified',
      description: verified
        ? (homepage?.description || sources[0]?.description || `Public search results establish ${company} as a business, but no definitive company description was available.`)
        : 'No independently retrievable public description was available.',
      products: inferProducts(combinedDescription, company),
    },
    targetCustomers: inferCustomers(combinedDescription),
    onlinePresence: {
      website,
      socialProfiles,
      observations: verified
        ? `Public search returned ${sources.length} relevant result${sources.length === 1 ? '' : 's'}, including ${sources[0]?.title || 'a source result'}.`
        : 'No public search results were available, so online presence could not be independently verified.',
    },
    businessAnalysis: {
      businessModel: inferBusinessModel(combinedDescription),
      positioning: verified
        ? 'Positioning is based only on publicly indexed descriptions and should be treated as preliminary.'
        : 'No sufficient evidence was available to establish market positioning.',
      strengths: inferStrengths(combinedDescription),
    },
    growthIdeas: growthIdeas(company, industry),
    sources: normalizedSources,
    unverified: [
      verified ? 'Financial performance, customer count, market share, and internal operational details may not be publicly established.' : 'Company overview and offerings could not be verified because no search sources were returned.',
      'Target customer segments and growth recommendations are analytical suggestions, not confirmed company facts.',
      'Search-index information can be incomplete or outdated; verify critical claims on the official website.',
    ],
  };
}

function inferIndustry(text) {
  const rules = [
    ['software', 'Software / Technology'], ['saas', 'Software / SaaS'], ['cloud', 'Cloud Technology'],
    ['bank', 'Financial Services'], ['financial', 'Financial Services'], ['health', 'Healthcare'],
    ['restaurant', 'Food & Beverage'], ['retail', 'Retail'], ['consult', 'Professional Services'],
    ['agency', 'Marketing & Professional Services'], ['manufacturing', 'Manufacturing'],
  ];
  const lower = text.toLowerCase();
  return rules.find(([term]) => lower.includes(term))?.[1] || null;
}

function inferProducts(text, company) {
  const lower = text.toLowerCase();
  const words = [];
  if (/software|platform|app|saas|cloud/.test(lower)) words.push('Software or digital platform services');
  if (/service|consult|agency/.test(lower)) words.push('Professional or advisory services');
  if (/product|device|hardware|equipment/.test(lower)) words.push('Physical or technology products');
  if (/store|shop|retail|clothing|fashion/.test(lower)) words.push('Retail or consumer offerings');
  if (/bank|insurance|financial|payment/.test(lower)) words.push('Financial products or services');
  if (!words.length) words.push(`Core products and services for ${company} were not clearly identified in the available public results`);
  return words;
}

function inferCustomers(text) {
  const lower = text.toLowerCase();
  const segments = [];
  if (/enterprise|business|organization/.test(lower)) segments.push('Organizations and enterprise decision-makers');
  if (/small business|smb|startup/.test(lower)) segments.push('Small businesses and startups');
  if (/consumer|personal|individual/.test(lower)) segments.push('Individual consumers');
  if (/government|public sector/.test(lower)) segments.push('Government and public-sector organizations');
  if (!segments.length) segments.push('Likely commercial or consumer customers; a precise segment could not be verified');
  return segments;
}

function inferBusinessModel(text) {
  const lower = text.toLowerCase();
  if (/subscription|monthly|annual|saas/.test(lower)) return 'Potential subscription or recurring-revenue model';
  if (/marketplace|commission|transaction/.test(lower)) return 'Potential marketplace or transaction-based model';
  if (/store|shop|retail|clothing|buy/.test(lower)) return 'Potential direct retail or product-sales model';
  if (/consult|agency|service/.test(lower)) return 'Potential service-led or project-based model';
  return 'A specific business model could not be verified from the available search evidence';
}

function inferStrengths(text) {
  const lower = text.toLowerCase();
  const strengths = [];
  if (/award|leader|leading|trusted/.test(lower)) strengths.push('Publicly described market credibility or category leadership');
  if (/secure|safe|compliance/.test(lower)) strengths.push('Possible trust or compliance positioning');
  if (/easy|simple|fast|efficient/.test(lower)) strengths.push('Possible ease-of-use or efficiency positioning');
  if (!strengths.length) strengths.push('Public strengths could not be confirmed beyond broad category visibility');
  return strengths;
}
