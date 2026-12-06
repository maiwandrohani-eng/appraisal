// Help text for the 360° form: what each area and statement means, with an
// example of what it looks like in practice. Display only — not stored.

import { localizedMap } from '@/lib/i18n'

export type Help = { meaning: string; example: string }

export const SECTION_HELP: Record<string, Help> = localizedMap({
  quality: {
    meaning: 'How accurate, complete and reliable the work is — and how much the person cares about getting it right.',
    example: 'Reports and files are correct the first time and rarely need to be redone.',
  },
  communication: {
    meaning: 'How clearly the person speaks and writes, listens to others and keeps people informed.',
    example: 'Sends a short, clear update after a meeting so everyone knows the next steps.',
  },
  teamwork: {
    meaning: 'How the person works with others to reach shared goals, and how dependable they are within the team.',
    example: 'Offers to help a colleague who is overloaded and delivers their own part on time.',
  },
  leadership: {
    meaning:
      'Professional behaviour, integrity and — for people who manage — leading people, money and strategy. Rate items that don’t apply to the role as “Meets expectations” (3) unless you have a reason not to.',
    example: 'Stays calm and fair when plans change, and owns their mistakes.',
  },
  initiative: {
    meaning: 'Acting without being asked: spotting problems or opportunities and doing something about them — with good judgment.',
    example: 'Notices a recurring delay and proposes a fix to their supervisor before it becomes a problem.',
  },
  innovation: {
    meaning: 'Looking for better ways of working and supporting new ideas — their own and other people’s.',
    example: 'Suggests a simpler shared tracker that saves the team time every week.',
  },
}, ['meaning', 'example'])

export const ITEM_HELP: Record<string, Help> = localizedMap({
  // Quality of work
  q1: {
    meaning: 'Aims for accurate, complete, well-presented work rather than “good enough”.',
    example: 'Double-checks figures and names before sending a report or a case file.',
  },
  q2: {
    meaning: 'Asks others to check or comment on their work and uses that feedback to improve it.',
    example: 'Shares a draft with the supervisor early and updates it based on the comments.',
  },
  q3: {
    meaning: 'Supports colleagues to raise the quality of their work.',
    example: 'Shows a new colleague how to complete a form correctly instead of fixing it for them.',
  },
  // Communication
  c1: {
    meaning: 'Gets the message across clearly when speaking and writing, suited to the audience.',
    example: 'Writes an email that a busy reader understands in one read, with the request at the top.',
  },
  c2: {
    meaning: 'Listens carefully, lets others finish, and checks they have understood.',
    example: 'Summarises what a colleague or beneficiary said before answering.',
  },
  c3: {
    meaning: 'Passes on useful information to the people who need it, without being asked.',
    example: 'Tells the team about a schedule change as soon as they hear about it.',
  },
  // Team work
  t1: {
    meaning: 'Has a positive effect on the team’s mood and results.',
    example: 'Brings solutions rather than complaints to team meetings.',
  },
  t2: {
    meaning: 'Helps make clear who does what, so the team works without gaps or overlap.',
    example: 'Suggests splitting tasks by strengths at the start of a project.',
  },
  t3: {
    meaning: 'Is reliable: does what they said, correctly and on time.',
    example: 'Delivers their part of a shared report by the agreed date without reminders.',
  },
  // Personal qualifications and leadership
  l1: {
    meaning: 'Represents INARA well with partners, donors, beneficiaries and the public.',
    example: 'Is respectful, prepared and professional in a meeting with a partner organization.',
  },
  l2: {
    meaning: 'Is approachable, respectful and pleasant to work with.',
    example: 'Colleagues feel comfortable asking them questions or for help.',
  },
  l3: {
    meaning: 'Handles new situations, priorities or ways of working without losing effectiveness.',
    example: 'Quickly adjusts their plans when an emergency changes the team’s priorities.',
  },
  l4: {
    meaning: 'Acts honestly and ethically, follows policies and owns their decisions and mistakes.',
    example: 'Reports their own error immediately and explains how they will fix it.',
  },
  l5: {
    meaning: 'Gives clear direction and instructions when others need them.',
    example: 'Explains the goal, the deadline and who to ask before handing over a task.',
  },
  l6: {
    meaning: 'Works through problems logically and makes fair, balanced decisions.',
    example: 'Listens to both sides of a disagreement before deciding how to proceed.',
  },
  l7: {
    meaning: 'For senior leaders: keeps INARA’s long-term strategy on track toward the mission. Others: contributes to it in their role.',
    example: 'Reviews progress against the annual plan each quarter and adjusts priorities.',
  },
  l8: {
    meaning: 'Uses evidence and sound judgment when planning, running and evaluating programs.',
    example: 'Uses data from the last program cycle to improve the design of the next one.',
  },
  l9: {
    meaning: 'Where the role involves it: handles contracts and legal documents correctly and with the right approvals.',
    example: 'Makes sure an agreement is reviewed and properly signed before work starts.',
  },
  l10: {
    meaning: 'Where the role involves money: keeps funds properly controlled and accounted for.',
    example: 'Keeps receipts and records so every expense can be explained in an audit.',
  },
  l11: {
    meaning: 'Where the role involves budgets: helps prepare them and makes sure spending stays within them.',
    example: 'Flags early when a project is likely to overspend and proposes options.',
  },
  l12: {
    meaning: 'For managers: builds and uses a capable team, delegating well instead of doing everything alone.',
    example: 'Holds regular team meetings and gives team members ownership of key areas.',
  },
  // Initiative
  i1: {
    meaning: 'Spots opportunities to improve things and acts on them.',
    example: 'Sees a funding call that fits a program and brings it to the manager.',
  },
  i2: {
    meaning: 'Looks for new, practical ways to make a bigger difference.',
    example: 'Proposes reaching more families by partnering with a local clinic.',
  },
  i3: {
    meaning: 'Knows when to act on their own and when to check with someone first.',
    example: 'Handles routine issues independently but asks before committing budget.',
  },
  // Innovative thinking
  n1: {
    meaning: 'Actively looks for new approaches that save time, money or effort.',
    example: 'Replaces a manual paper process with a simple shared spreadsheet.',
  },
  n2: {
    meaning: 'Is open to new ideas, supports them and encourages others to suggest improvements.',
    example: 'Gives a colleague’s new idea a fair trial instead of saying “we’ve always done it this way”.',
  },
  n3: {
    meaning: 'Recognizes and thanks people who come up with creative solutions.',
    example: 'Credits a team member by name when their idea improves the work.',
  },
}, ['meaning', 'example'])
