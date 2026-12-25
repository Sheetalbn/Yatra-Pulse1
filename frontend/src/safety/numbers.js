// Emergency and help numbers shown on the Safety screen. Each one is taken from an official page, named here;
// nothing is guessed. Checked 25 Dec 2026. A number that only works in Tamil Nadu says so and is shown only there.
export const HELPLINES = [
  { id: '112', number: '112', label: 'Emergency (police, fire, ambulance)', main: true,
    source: 'Ministry of Home Affairs: ERSS, one emergency number 112', url: 'https://112.gov.in/about' },
  { id: '100', number: '100', label: 'Police', source: 'Incredible India: emergency numbers', url: 'https://www.incredibleindia.gov.in/en/emergency' },
  { id: '101', number: '101', label: 'Fire', source: 'Incredible India: emergency numbers', url: 'https://www.incredibleindia.gov.in/en/emergency' },
  { id: '108', number: '108', label: 'Ambulance (Tamil Nadu)', state: 'Tamil Nadu',
    source: 'Govt of Tamil Nadu town pages (e.g. Chidambaram important contacts)', url: 'https://www.tnurbantree.tn.gov.in/chidambaram/important-contacts/' },
  { id: '181', number: '181', label: "Women's helpline (Tamil Nadu)", state: 'Tamil Nadu',
    source: 'india.gov.in helpline directory', url: 'https://india.gov.in/directory/helpline' },
  { id: '1363', number: '1363', alt: '1800-11-1363', label: 'Tourist helpline (24×7, 12 languages)',
    source: 'Ministry of Tourism', url: 'https://tourism.gov.in/' },
  { id: '1073', number: '1073', label: 'Road accident help', source: 'Ministry of Tourism India map', url: 'https://tourism.gov.in/sites/default/files/2024-04/MOT%20India%20Map_Digital.pdf' },
]

/** Helplines for a region: national ones everywhere, state ones only in that state. */
export function helplinesFor(regionState) {
  return HELPLINES.filter((h) => !h.state || h.state === regionState)
}

export const telHref = (number) => `tel:${String(number).replace(/[^\d+]/g, '')}`
