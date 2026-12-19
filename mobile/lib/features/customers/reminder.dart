import 'package:intl/intl.dart';

import '../../data/models.dart';

/// NPCI UPI payment link (opens the payer's own UPI app with amount filled in).
/// Only for INR; returns null otherwise or when no UPI ID is set.
String? upiPayLink({
  required String? upiId,
  required String payeeName,
  required Customer customer,
}) {
  if (upiId == null ||
      upiId.isEmpty ||
      customer.balance.currency != 'INR' ||
      !customer.balance.isPositive) {
    return null;
  }
  final q = {
    'pa': upiId,
    'pn': payeeName,
    'am': customer.balance.toDecimalString(),
    'cu': 'INR',
    'tn': 'Payment to $payeeName',
  }.entries.map((e) => '${e.key}=${Uri.encodeComponent(e.value)}').join('&');
  return 'upi://pay?$q';
}

/// WhatsApp/SMS reminder text. Plain, polite, specific.
String buildReminder({
  required String business,
  required Customer customer,
  String? upiId,
  DateTime? now,
}) {
  final due = DueStatus.of(customer.dueDate, now: now);
  final dueLine = customer.dueDate == null
      ? ''
      : due!.overdue
      ? ' It was due on ${DateFormat.yMMMd().format(customer.dueDate!)}.'
      : ' It is due on ${DateFormat.yMMMd().format(customer.dueDate!)}.';
  final link = upiPayLink(
    upiId: upiId,
    payeeName: business,
    customer: customer,
  );
  return [
    'Hello ${customer.name}, this is a friendly reminder from $business.',
    'Your outstanding balance is ${customer.balance.format()}.$dueLine',
    if (link != null) 'Pay by UPI: $link',
    'Thank you!',
  ].join('\n');
}
