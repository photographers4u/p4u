/// Fixed choices the explore API understands (mirrors the website).
library;

/// Category chips, keyed by the website's speciality slugs. null = all.
const categories = <(String label, String? slug)>[
  ('All', null),
  ('Wedding', 'wedding'),
  ('Couple shoot', 'couple-shoot'),
  ('Portrait', 'portrait'),
  ('Event', 'event'),
  ('Maternity', 'maternity-shoot'),
  ('Baby shoot', 'baby-shoot'),
  ('Fashion', 'fashion-model'),
];

const popularCities = [
  'Mumbai', 'Bengaluru', 'Pune', 'Hyderabad', 'Chennai', 'Kolkata', 'Ahmedabad', 'Jaipur', 'Kochi',
];

const cities = [
  'Agra', 'Ahmedabad', 'Amritsar', 'Asansol', 'Aurangabad', 'Bengaluru', 'Bhopal',
  'Chandigarh', 'Chennai', 'Coimbatore', 'Dhanbad', 'Durg-Bhilai Nagar', 'Faridabad',
  'Ghaziabad', 'Gwalior', 'Hyderabad', 'Indore', 'Jabalpur', 'Jaipur', 'Jamshedpur',
  'Jodhpur', 'Kanpur', 'Kochi', 'Kolkata', 'Kollam', 'Kota', 'Kozhikode', 'Lucknow',
  'Ludhiana', 'Madurai', 'Malappuram', 'Meerut', 'Mumbai', 'Nagpur', 'Nashik', 'Patna',
  'Pimpri-Chinchwad', 'Prayagraj', 'Pune', 'Raipur', 'Rajkot', 'Ranchi', 'Srinagar',
  'Surat', 'Thane', 'Thrissur', 'Tiruchirappalli', 'Tiruppur', 'Vadodara', 'Varanasi',
  'Vasai-Virar', 'Vijayawada', 'Visakhapatnam',
];

/// The API matches experience exactly, so these are exact year values.
const experienceYears = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10+'];

enum Sort {
  newest('newest', 'Recommended'),
  oldest('oldest', 'Oldest first'),
  nameAsc('name_asc', 'Name A–Z'),
  nameDesc('name_desc', 'Name Z–A');

  const Sort(this.value, this.label);

  final String value;
  final String label;
}

/// Enquiry shoot types: label shown, value the API takes.
const shootTypes = <(String label, String value)>[
  ('Wedding', 'wedding'),
  ('Pre-wedding', 'pre_wedding'),
  ('Engagement', 'engagement'),
  ('Maternity', 'maternity'),
  ('Baby', 'baby'),
  ('Portrait', 'portrait'),
  ('Birthday', 'birthday'),
  ('Fashion', 'fashion'),
  ('Corporate', 'corporate'),
  ('Other', 'other'),
];

const budgets = ['Under ₹30k', '₹30k–60k', '₹60k–1L', '₹1L+'];

/// Best guess at the shoot type from a photographer's main speciality.
String? guessShoot(String? speciality) {
  final s = (speciality ?? '').toLowerCase();
  if (s.isEmpty) return null;
  if (s.contains('pre')) return 'pre_wedding';
  for (final (label, value) in shootTypes) {
    if (s.contains(label.toLowerCase())) return value;
  }
  return null;
}
