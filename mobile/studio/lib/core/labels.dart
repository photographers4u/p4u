// GENERATED from src/lib/studio.ts by the labels script. Do not edit by hand.
// ignore_for_file: constant_identifier_names

abstract final class L {
  static const contractStatusLabels = <String, String>{
    'pending': 'Pending',
    'sent': 'Sent',
    'viewed': 'Viewed',
    'accepted': 'Signed',
  };
  static const crewSlotLabels = <String, String>{
    'candid_photographer': 'Candid photographers',
    'traditional_photographer': 'Traditional photographers',
    'cinematographer': 'Cinematographers',
    'videographer': 'Videographers',
    'drone': 'Drone',
    'assistant': 'Assistants',
    'lightman': 'Lightmen',
  };
  static const dataStatusLabels = <String, String>{
    'pending': 'Not recorded',
    'copied': 'Copied',
    'backed_up': 'Backed up',
  };
  static const deliverableEditLabels = <String, String>{
    'edited': 'Edited',
    'unedited': 'Unedited',
  };
  static const deliverableTypeLabels = <String, String>{
    'candid_photos': 'Candid photos',
    'traditional_photos': 'Traditional photos',
    'cinematic_film': 'Cinematic film',
    'traditional_video': 'Traditional video',
    'highlight_reel': 'Highlight reel',
    'teaser': 'Teaser',
    'reels': 'Instagram reels',
    'album': 'Album',
    'drone_footage': 'Drone footage',
    'raw_footage': 'Raw footage',
    'prints': 'Prints',
  };
  static const enquiryChannelLabels = <String, String>{
    'manual': 'Added by you',
    'p4u_profile': 'P4U profile',
    'landing_page': 'Landing page',
    'p4u_call': 'Called via P4U',
  };
  static const enquirySourceLabels = <String, String>{
    'p4u': 'Photographers4U',
    'instagram': 'Instagram',
    'facebook': 'Facebook',
    'whatsapp': 'WhatsApp',
    'google': 'Google',
    'referral': 'Referral',
    'website': 'Website',
    'walk_in': 'Walk-in',
    'other': 'Other',
  };
  static const enquiryStatusLabels = <String, String>{
    'new': 'New',
    'proposal_sent': 'Quote sent',
    'following_up': 'Following up',
    'booked': 'Booked',
    'lost': 'Lost',
  };
  static const eventServiceLabels = <String, String>{
    'photo_booth': 'Photo booth',
    'booth_360': '360° video booth',
    'live_streaming': 'Live streaming',
    'led_wall': 'LED wall',
    'same_day_edit': 'Same-day edit',
    'instant_prints': 'Instant prints',
    'reels': 'Reels coverage',
    'album': 'Album',
  };
  static const expenseCategoryLabels = <String, String>{
    'equipment': 'Equipment',
    'travel': 'Travel',
    'food': 'Food',
    'accommodation': 'Accommodation',
    'rent': 'Rent',
    'software': 'Software',
    'marketing': 'Marketing',
    'salaries': 'Salaries',
    'printing': 'Printing & albums',
    'other': 'Other',
  };
  static const followUpModeLabels = <String, String>{
    'call': 'Call',
    'whatsapp': 'WhatsApp',
    'meeting': 'Meeting',
    'email': 'Email',
  };
  static const followUpStateLabels = <String, String>{
    'overdue': 'Overdue',
    'today': 'Due today',
    'upcoming': 'Scheduled',
    'done': 'Taken',
    'missed': 'Not taken',
  };
  static const invoiceDueLabels = <String, String>{
    '7': '7 days',
    '15': '15 days',
    '30': '30 days',
    'custom': 'Custom',
    'on_receipt': 'On receipt',
  };
  static const invoiceKindLabels = <String, String>{
    'advance': 'Advance',
    'instalment': 'Instalment',
    'final': 'Final balance',
    'custom': 'Invoice',
  };
  static const invoiceStatusLabels = <String, String>{
    'draft': 'Draft',
    'sent': 'Sent',
    'part_paid': 'Part paid',
    'paid': 'Paid',
    'overdue': 'Overdue',
    'void': 'Cancelled',
  };
  static const landingFieldLabels = <String, String>{
    'email': 'Email',
    'shootType': 'Shoot type',
    'eventDate': 'Event date',
    'venue': 'Location / venue',
    'guests': 'Number of guests',
    'budget': 'Budget',
    'message': 'Tell us more',
  };
  static const memberRoleLabels = <String, String>{
    'photographer': 'Photographer',
    'cinematographer': 'Cinematographer',
    'editor': 'Editor',
    'assistant': 'Assistant',
    'drone_operator': 'Drone operator',
    'album_designer': 'Album designer',
    'other': 'Other',
  };
  static const memberTypeLabels = <String, String>{
    'in_house': 'In-house',
    'freelancer': 'Freelancer',
  };
  static const paymentModeLabels = <String, String>{
    'upi': 'UPI',
    'bank_transfer': 'Bank transfer',
    'cash': 'Cash',
    'card': 'Card',
    'cheque': 'Cheque',
    'online': 'Online',
    'other': 'Other',
  };
  static const projectStatusLabels = <String, String>{
    'active': 'Active',
    'completed': 'Completed',
    'archived': 'Archived',
  };
  static const quotationStatusLabels = <String, String>{
    'draft': 'Draft',
    'sent': 'Sent',
    'accepted': 'Accepted',
    'changes_requested': 'Changes asked',
    'declined': 'Declined',
    'superseded': 'Replaced',
  };
  static const requestCategoryLabels = <String, String>{
    'photos': 'Photos',
    'video': 'Film',
    'album': 'Album',
    'other': 'Other',
  };
  static const shootTypeLabels = <String, String>{
    'wedding': 'Wedding',
    'pre_wedding': 'Pre-wedding',
    'engagement': 'Engagement',
    'birthday': 'Birthday',
    'maternity': 'Maternity',
    'baby': 'Baby shoot',
    'corporate': 'Corporate',
    'portrait': 'Portrait',
    'product': 'Product',
    'fashion': 'Fashion',
    'other': 'Other',
  };
  static const taskPriorityLabels = <String, String>{
    'none': 'No priority',
    'low': 'Low',
    'medium': 'Medium',
    'high': 'High',
  };
  static const taskStatusLabels = <String, String>{
    'not_started': 'Not started',
    'in_progress': 'In progress',
    'review': 'For review',
    'done': 'Done',
  };
  static const taskTypeLabels = <String, String>{
    'photos': 'Photos',
    'video': 'Film',
    'album': 'Album',
    'reel': 'Reel',
    'teaser': 'Teaser',
    'other': 'Other',
  };
  static const transactionKindLabels = <String, String>{
    'payment': 'Client payment',
    'expense': 'Expense',
    'payout': 'Crew payout',
  };

  /// Label for a value, or the value itself.
  static String of(Map<String, String> map, String? value) =>
      value == null ? '' : (map[value] ?? value);
}

