// Display labels. The server is the source of truth for which values are valid.
export const STOP_TYPE_LABELS = {
  college: 'College',
  campus_area: 'Campus area',
  hangout: 'Hangout',
  food: 'Food',
  transport_hub: 'Transport hub',
  landmark: 'Landmark',
  residence: 'Residence',
  shop: 'Shop',
};

export const STATUS_LABELS = {
  scheduled: 'Scheduled',
  active: 'In progress',
  completed: 'Completed',
  cancelled: 'Cancelled',
  removed: 'Removed by admin',
};

export const BOOKING_STATUS_LABELS = {
  pending: 'Waiting for the driver',
  accepted: 'Accepted',
  declined: 'Declined',
  cancelled: 'Cancelled',
};

// Feed tabs. The keys must match FEED_SECTIONS on the server, which does the
// filtering; "women" is only shown to female users (and enforced by the server).
export const FEED_TABS = [
  ['all', 'All upcoming'],
  ['today', 'Today'],
  ['tomorrow', 'Tomorrow'],
  ['stations', 'Airport and stations'],
  ['udupi', 'To Udupi'],
  ['manipal', 'Around Manipal'],
  ['women', 'Women-only'],
];

export const NOTE_MAX_LENGTH = 280;
