import 'package:flutter/material.dart';

import '../../app/theme.dart';
import '../../data/models.dart';

/// "Due in 3 days" / "Overdue 5 days" chip. Overdue uses the warning colour.
class DueChip extends StatelessWidget {
  const DueChip(this.due, {super.key});
  final DueStatus due;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final color = due.overdue
        ? t.colorScheme.error
        : (due.days <= 3
              ? t.colorScheme.warningColor
              : t.colorScheme.onSurfaceVariant);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(6),
      ),
      child: Text(
        due.label,
        style: t.textTheme.labelSmall?.copyWith(
          color: color,
          fontWeight: FontWeight.w700,
        ),
      ),
    );
  }
}

/// Date field row with picker and clear, used by the party forms.
class DueDateField extends StatelessWidget {
  const DueDateField({
    super.key,
    required this.value,
    required this.onChanged,
    this.label = 'Payment due date',
  });
  final DateTime? value;
  final ValueChanged<DateTime?> onChanged;
  final String label;

  @override
  Widget build(BuildContext context) {
    final now = DateTime.now();
    return ListTile(
      contentPadding: EdgeInsets.zero,
      leading: const Icon(Icons.event_available_outlined),
      title: Text(label),
      subtitle: Text(
        value == null
            ? 'Not set'
            : MaterialLocalizations.of(context).formatMediumDate(value!),
      ),
      trailing: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (value != null)
            IconButton(
              tooltip: 'Clear due date',
              onPressed: () => onChanged(null),
              icon: const Icon(Icons.close_rounded),
            ),
          TextButton(
            onPressed: () async {
              final d = await showDatePicker(
                context: context,
                initialDate: value ?? now.add(const Duration(days: 7)),
                firstDate: DateTime(now.year - 1),
                lastDate: DateTime(now.year + 3),
              );
              if (d != null) onChanged(d);
            },
            child: Text(value == null ? 'Set' : 'Change'),
          ),
        ],
      ),
    );
  }
}
