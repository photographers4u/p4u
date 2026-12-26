import 'package:flutter/material.dart';
import 'package:p4u_core/ui/format.dart';
import 'package:p4u_core/ui/tokens.dart';
import 'package:p4u_core/ui/widgets.dart';
import 'package:table_calendar/table_calendar.dart';

/// Calendar-day helpers on `YYYY-MM-DD` keys (no time zones), shared by the
/// schedule and follow-up screens.
abstract final class DayKeys {
  /// 1 = Monday … 7 = Sunday.
  static int weekday(String key) => Fmt.dateOfKey(key).weekday;

  static String mondayOf(String key) => Fmt.addDays(key, -(weekday(key) - 1));

  static String sundayOf(String key) => Fmt.addDays(key, -(weekday(key) % 7));

  static String monthStart(String key) => '${key.substring(0, 7)}-01';

  static String shiftMonth(String key, int months) {
    final date = Fmt.dateOfKey(monthStart(key));
    return Fmt.keyOf(DateTime(date.year, date.month + months, 1));
  }

  /// Every day in [from, to).
  static List<String> range(String from, String to) {
    final days = <String>[];
    for (var day = from; day.compareTo(to) < 0; day = Fmt.addDays(day, 1)) {
      days.add(day);
    }
    return days;
  }
}

/// "18:30" -> "6:30 pm", "08:00" -> "8 am".
String? shortTime(String? time) {
  if (time == null || !RegExp(r'^\d{1,2}:\d{2}').hasMatch(time)) return null;
  final parts = time.split(':');
  final h = int.parse(parts[0]);
  final m = int.parse(parts[1].substring(0, 2));
  final hour = h % 12 == 0 ? 12 : h % 12;
  return '$hour${m == 0 ? '' : ':${m.toString().padLeft(2, '0')}'} ${h < 12 ? 'am' : 'pm'}';
}

/// Previous / label / next, plus "Today" when the period doesn't hold today.
class PeriodBar extends StatelessWidget {
  const PeriodBar({
    super.key,
    required this.label,
    required this.onPrev,
    required this.onNext,
    this.onToday,
  });

  final String label;
  final VoidCallback onPrev;
  final VoidCallback onNext;

  /// Null when today is already in view.
  final VoidCallback? onToday;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return SectionCard(
      padding: const EdgeInsets.symmetric(horizontal: Space.xs, vertical: 2),
      child: Row(
        children: [
          IconButton(
            tooltip: 'Previous',
            icon: const Icon(Icons.chevron_left_rounded),
            onPressed: onPrev,
          ),
          Expanded(
            child: Text(
              label,
              textAlign: TextAlign.center,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: theme.textTheme.titleSmall,
            ),
          ),
          if (onToday != null)
            TextButton(onPressed: onToday, child: const Text('Today')),
          IconButton(
            tooltip: 'Next',
            icon: const Icon(Icons.chevron_right_rounded),
            onPressed: onNext,
          ),
        ],
      ),
    );
  }
}

/// A month grid with coloured dots per day (table_calendar), no header of
/// its own (pair it with [PeriodBar]). Only horizontal swipes, so the page
/// keeps its single vertical scroll.
class MonthCalendar extends StatelessWidget {
  const MonthCalendar({
    super.key,
    required this.month,
    required this.selected,
    required this.markers,
    required this.onDaySelected,
    required this.onMonthChanged,
    this.startOnMonday = true,
  });

  /// Any day in the month shown (`YYYY-MM-DD`).
  final String month;
  final String? selected;

  /// Dot colours by day key.
  final Map<String, List<Color>> markers;
  final ValueChanged<String> onDaySelected;

  /// First day of the month swiped to.
  final ValueChanged<String> onMonthChanged;
  final bool startOnMonday;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    final monthKey = DayKeys.monthStart(month);
    final focused = selected != null && selected!.startsWith(monthKey.substring(0, 7))
        ? Fmt.dateOfKey(selected!)
        : Fmt.dateOfKey(monthKey);
    final now = DateTime.now();
    final dayText = theme.textTheme.bodyMedium ?? const TextStyle();
    return SectionCard(
      padding: const EdgeInsets.fromLTRB(Space.sm, Space.md, Space.sm, Space.sm),
      child: TableCalendar<Color>(
        focusedDay: focused,
        firstDay: DateTime(now.year - 5),
        lastDay: DateTime(now.year + 5, 12, 31),
        headerVisible: false,
        startingDayOfWeek: startOnMonday ? StartingDayOfWeek.monday : StartingDayOfWeek.sunday,
        availableGestures: AvailableGestures.horizontalSwipe,
        rowHeight: 46,
        daysOfWeekHeight: 22,
        selectedDayPredicate: (day) => selected != null && Fmt.keyOf(day) == selected,
        eventLoader: (day) => markers[Fmt.keyOf(day)] ?? const [],
        onDaySelected: (day, _) => onDaySelected(Fmt.keyOf(day)),
        onPageChanged: (day) => onMonthChanged(Fmt.keyOf(DateTime(day.year, day.month, 1))),
        daysOfWeekStyle: DaysOfWeekStyle(
          weekdayStyle: theme.textTheme.labelSmall!.copyWith(color: scheme.onSurfaceVariant),
          weekendStyle: theme.textTheme.labelSmall!.copyWith(color: scheme.onSurfaceVariant),
        ),
        calendarStyle: CalendarStyle(
          cellMargin: const EdgeInsets.all(5),
          defaultTextStyle: dayText,
          weekendTextStyle: dayText,
          outsideTextStyle: dayText.copyWith(color: AppColors.faint),
          todayTextStyle: dayText.copyWith(color: AppColors.primary, fontWeight: FontWeight.w700),
          todayDecoration: BoxDecoration(color: AppColors.primary.withValues(alpha: 0.1), shape: BoxShape.circle),
          selectedTextStyle: dayText.copyWith(color: Colors.white, fontWeight: FontWeight.w700),
          selectedDecoration: const BoxDecoration(color: AppColors.primary, shape: BoxShape.circle),
        ),
        calendarBuilders: CalendarBuilders<Color>(
          markerBuilder: (context, day, colors) {
            if (colors.isEmpty) return null;
            return Positioned(
              bottom: 2,
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  for (final color in colors.take(3))
                    Container(
                      width: 5,
                      height: 5,
                      margin: const EdgeInsets.symmetric(horizontal: 1),
                      decoration: BoxDecoration(color: color, shape: BoxShape.circle),
                    ),
                  if (colors.length > 3)
                    Padding(
                      padding: const EdgeInsets.only(left: 1),
                      child: Text('+', style: TextStyle(fontSize: 8, height: 1, color: scheme.onSurfaceVariant)),
                    ),
                ],
              ),
            );
          },
        ),
      ),
    );
  }
}

/// Coloured dot + label, for legends.
class DotLabel extends StatelessWidget {
  const DotLabel({super.key, required this.color, required this.label});

  final Color color;
  final String label;

  @override
  Widget build(BuildContext context) => Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(width: 8, height: 8, decoration: BoxDecoration(color: color, shape: BoxShape.circle)),
          const SizedBox(width: 6),
          Text(label, style: Theme.of(context).textTheme.bodySmall),
        ],
      );
}
