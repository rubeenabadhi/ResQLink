// "Back" that returns to the page you really came from.
//
// When one page opens another it passes `from: { page, params }` along (see withBack). The next page's Back
// button then goes to that page, with its own filters/params restored. Because `from` is nested, a longer
// path (Assignments -> Offers -> Team) walks back one step at a time.

// Names shown on the Back button
export const PAGE_LABEL = {
  'admin-emergencies': 'Emergency Management',
  'admin-assignments': 'Assignment Management',
  'admin-monitoring': 'Live Monitoring',
  'admin-emergency-offers': 'Request Offers',
  'admin-assignment-details': 'Assignment Details',
  'admin-dashboard': 'Dashboard',
  'admin-feedback': 'Complaints & Feedback',
  'admin-users': 'User Management',
  'admin-volunteers': 'Volunteer Management',
};

// Where Back should go from the current page: the page it was opened from, or `fallback` when opened directly
export function backInfo(pageParams, fallback) {
  const from = pageParams && pageParams.from;
  const page = (from && from.page) || fallback;
  return { page, params: (from && from.params) || {}, label: PAGE_LABEL[page] || 'Back' };
}

// Params for opening another page from this one while remembering the way back
export function withBack(currentPage, currentParams, params = {}) {
  return { ...params, from: { page: currentPage, params: currentParams || {} } };
}
