/**
 * Presenter directory.
 *
 * IDs are stable, URL-safe slugs used by /dashboard/employee/presenters/[id].
 * Each course in `courses.ts` references presenters by these IDs.
 */

export interface PresenterSocial {
  kind: 'linkedin' | 'twitter' | 'website' | 'email';
  /** Display label, e.g. "linkedin.com/in/jdoe". */
  label: string;
  /** Full URL or mailto:. */
  href: string;
}

export interface Presenter {
  id: string;
  name: string;
  title: string;
  /** Optional photo URL — falls back to initials in the avatar component. */
  photoUrl?: string;
  bio: string;
  socials: PresenterSocial[];
}

export const PRESENTERS: Presenter[] = [
  {
    id: 'nayomal-balasuriya',
    name: 'Dr. Nayomal Balasuriya',
    title: 'Self-Awareness & Foundation Coach',
    bio:
      'Dr. Nayomal Balasuriya helps executives build the inner foundation that great careers are made of — ownership, emotional intelligence, and the discipline to keep showing up. He has spent two decades coaching senior leaders across South Asia.',
    socials: [
      { kind: 'linkedin', label: 'linkedin.com/in/nayomal-balasuriya', href: 'https://www.linkedin.com/' },
      { kind: 'email',    label: 'nayomal@spaizetrans.lk',                  href: 'mailto:nayomal@spaizetrans.lk' },
    ],
  },
  {
    id: 'bathiya-arthnayake',
    name: 'Bathiya Arthnayake',
    title: 'Productivity & Habits Mentor',
    bio:
      'Bathiya Arthnayake teaches busy executives how to redesign their week around what matters most. His sessions are practical, energising, and built on systems you can keep using long after the series ends.',
    socials: [
      { kind: 'linkedin', label: 'linkedin.com/in/bathiya-arthnayake', href: 'https://www.linkedin.com/' },
      { kind: 'twitter',  label: '@bathiya_a',                          href: 'https://x.com/' },
    ],
  },
  {
    id: 'ramidu-randeni',
    name: 'Ramidu Randeni',
    title: 'Co-Mentor — Productivity & Habits',
    bio:
      'Ramidu Randeni partners with Bathiya on the productivity track. He brings deep operational experience, helping executives translate big habits into the boring, repeatable rituals that actually move the needle.',
    socials: [
      { kind: 'linkedin', label: 'linkedin.com/in/ramidu-randeni', href: 'https://www.linkedin.com/' },
    ],
  },
  {
    id: 'wasana-maithree',
    name: 'Dr. Wasana Maithree',
    title: 'Communication & Interpersonal Skills Lead',
    bio:
      'Dr. Wasana Maithree blends behavioural science with everyday workplace situations to help leaders communicate with clarity, empathy, and presence — even in conversations they would rather avoid.',
    socials: [
      { kind: 'linkedin', label: 'linkedin.com/in/wasana-maithree', href: 'https://www.linkedin.com/' },
      { kind: 'email',    label: 'wasana@spaizetrans.lk',                href: 'mailto:wasana@spaizetrans.lk' },
    ],
  },
  {
    id: 'suranga-thennakoon',
    name: 'Suranga Thennakoon',
    title: 'Leadership & Management Faculty',
    bio:
      'Suranga Thennakoon has led large teams across financial services and tech, and now teaches the leadership transition he wishes he had been taught earlier — from individual contributor to trusted, decisive, ethical leader.',
    socials: [
      { kind: 'linkedin', label: 'linkedin.com/in/suranga-thennakoon', href: 'https://www.linkedin.com/' },
      { kind: 'website',  label: 'surangat.com',                        href: 'https://example.com/' },
    ],
  },
  {
    id: 'yasas-hewage',
    name: 'Yasas Hewage',
    title: 'Career Growth & Professional Excellence',
    bio:
      'Yasas Hewage works with high-performing professionals to plan the next decade of their careers — personal brand, networking, presentation craft, and the political fluency it takes to reach senior leadership.',
    socials: [
      { kind: 'linkedin', label: 'linkedin.com/in/yasas-hewage', href: 'https://www.linkedin.com/' },
      { kind: 'twitter',  label: '@yasashewage',                  href: 'https://x.com/' },
    ],
  },
  {
    id: 'hiran-amarasekara',
    name: 'Professor Hiran Amarasekara',
    title: 'AI for Business — Faculty',
    bio:
      'Professor Hiran Amarasekara translates the AI revolution into something every executive can actually use. His sessions cover how AI changes day-to-day work, decision-making, and what to learn next.',
    socials: [
      { kind: 'linkedin', label: 'linkedin.com/in/hiran-amarasekara', href: 'https://www.linkedin.com/' },
      { kind: 'website',  label: 'hiranamarasekara.lk',                href: 'https://example.com/' },
    ],
  },
  {
    id: 'prasanna-pathmanadan',
    name: 'Prasanna Pathmanadan',
    title: 'Personal Grooming & Etiquette',
    bio:
      'Prasanna Pathmanadan teaches executive presence the old-fashioned way — grooming, etiquette, and the small details that change how a room reads you. His track partners with the AI module to round out the modern executive.',
    socials: [
      { kind: 'linkedin', label: 'linkedin.com/in/prasanna-pathmanadan', href: 'https://www.linkedin.com/' },
    ],
  },
  {
    id: 'abdus-salam',
    name: 'Abdus Salam',
    title: 'Guest Speaker',
    bio:
      'Abdus Salam joins selected sessions as a guest speaker, sharing first-hand stories from the field that bring the curriculum to life.',
    socials: [
      { kind: 'linkedin', label: 'linkedin.com/in/abdus-salam', href: 'https://www.linkedin.com/' },
    ],
  },
];

export function getPresenter(id: string): Presenter | undefined {
  return PRESENTERS.find((p) => p.id === id);
}
