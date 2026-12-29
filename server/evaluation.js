export const evaluationQuestions = [
  {
    id: 'BR-001',
    company: 'Microsoft',
    question: 'Provide a company overview and state its principal products.',
    expectedAnswer: 'Microsoft is a technology company offering software, cloud, devices, gaming, and productivity services such as Microsoft 365 and Azure.',
    keyFacts: ['technology company', 'Microsoft 365', 'Azure', 'cloud'],
    evidenceRequired: ['official website'],
    criteria: 'Factual overview, official evidence, and principal offerings.',
  },
  {
    id: 'BR-002',
    company: 'Patagonia',
    question: 'What products and services does Patagonia sell?',
    expectedAnswer: 'Patagonia sells outdoor clothing and gear, with a focus on durable apparel and environmental responsibility.',
    keyFacts: ['outdoor', 'clothing', 'gear', 'environment'],
    evidenceRequired: ['official website'],
    criteria: 'Accurate product categories and credible source support.',
  },
  {
    id: 'BR-003',
    company: 'Notion',
    question: 'Identify Notion’s likely target customers.',
    expectedAnswer: 'Notion serves individuals, teams, startups, and organizations using collaborative workspace software.',
    keyFacts: ['teams', 'individual', 'workspace', 'organization'],
    evidenceRequired: ['official website'],
    criteria: 'Relevant customer segments and clearly labeled analysis.',
  },
  {
    id: 'BR-004',
    company: 'Stripe',
    question: 'Describe Stripe’s business model and principal offering.',
    expectedAnswer: 'Stripe provides internet payment infrastructure and may charge transaction or service fees.',
    keyFacts: ['payment', 'transaction', 'platform'],
    evidenceRequired: ['official website'],
    criteria: 'Verifiable payment products and conservative model language.',
  },
  {
    id: 'BR-005',
    company: 'Airbnb',
    question: 'What is Airbnb’s official online presence?',
    expectedAnswer: 'Airbnb operates an official Airbnb website and publicly established social profiles.',
    keyFacts: ['website', 'official', 'airbnb'],
    evidenceRequired: ['official domain', 'public source'],
    criteria: 'Official domain identification and evidence quality.',
  },
  {
    id: 'BR-006',
    company: 'Tesla',
    question: 'Describe Tesla’s market positioning and principal offering.',
    expectedAnswer: 'Tesla is positioned as an electric vehicle and clean-energy company offering vehicles and related energy products.',
    keyFacts: ['electric', 'vehicle', 'energy'],
    evidenceRequired: ['official website'],
    criteria: 'Correct category positioning and supported offerings.',
  },
  {
    id: 'BR-007',
    company: 'Starbucks',
    question: 'Identify Starbucks’s public business strengths.',
    expectedAnswer: 'Publicly discussed strengths include brand recognition, retail scale, and broad global presence.',
    keyFacts: ['brand', 'retail', 'global'],
    evidenceRequired: ['company or reputable public sources'],
    criteria: 'Strengths are evidence-based and not invented.',
  },
  {
    id: 'BR-008',
    company: 'Zoom',
    question: 'Identify publicly verifiable challenges or limitations for Zoom.',
    expectedAnswer: 'Public sources may discuss competition, security, privacy, and changing demand after pandemic-era adoption.',
    keyFacts: ['competition', 'security', 'privacy'],
    evidenceRequired: ['reputable public sources'],
    criteria: 'Conservative limitations and visible uncertainty.',
  },
  {
    id: 'BR-009',
    company: 'Adobe',
    question: 'Recommend three practical growth opportunities for Adobe.',
    expectedAnswer: 'Appropriate ideas may include owned demand generation, new customer segments, and proof-based trust building.',
    keyFacts: ['growth', 'customer', 'proof'],
    evidenceRequired: ['report growth section'],
    criteria: 'Exactly three actionable, clearly AI-generated ideas.',
  },
  {
    id: 'BR-010',
    company: 'Salesforce',
    question: 'Produce a comprehensive research overview of Salesforce.',
    expectedAnswer: 'Salesforce is a cloud software company serving organizations with customer relationship and enterprise cloud services.',
    keyFacts: ['Salesforce', 'cloud', 'customer', 'software', 'enterprise'],
    evidenceRequired: ['official website', 'public sources'],
    criteria: 'Overview, target customers, offerings, citations, and limitations.',
  },
];

export function evaluateActualAnswer(question, report) {
  const actual = [
    report.overview?.description,
    report.overview?.industry,
    ...(report.overview?.products || []),
    ...(report.targetCustomers || []),
    report.onlinePresence?.website,
    report.onlinePresence?.observations,
    report.businessAnalysis?.businessModel,
    report.businessAnalysis?.positioning,
    ...(report.growthIdeas || []).map((idea) => `${idea.opportunity} ${idea.action} ${idea.benefit} ${idea.implementation}`),
  ].filter(Boolean).join(' ').toLowerCase();

  const facts = question.keyFacts.filter((fact) => actual.includes(fact.toLowerCase()));
  const factual = question.keyFacts.length ? (facts.length / question.keyFacts.length) * 100 : 100;
  const citations = Array.isArray(report.sources) ? report.sources.length : 0;
  const citationCoverage = citations > 0 ? Math.min(100, 60 + citations * 5) : 0;
  const growthComplete = report.growthIdeas?.length === 3 ? 100 : 0;
  const completeness = Math.round(((factual + citationCoverage + growthComplete) / 300) * 100);
  const unsupportedClaims = Array.isArray(report.unverified) ? report.unverified.length : 0;
  const score = Math.round(Math.min(100, factual * 0.6 + citationCoverage * 0.25 + growthComplete * 0.15));

  return {
    questionId: question.id,
    company: question.company,
    question: question.question,
    expectedAnswer: question.expectedAnswer,
    actualAnswer: actual.slice(0, 4000),
    accuracyScore: score,
    factualCorrectness: Math.round(factual),
    completeness,
    citationCoverage: Math.round(citationCoverage),
    citations,
    unsupportedClaims,
    evaluationNotes: `Matched ${facts.length}/${question.keyFacts.length} key facts. ${question.criteria}`,
  };
}
