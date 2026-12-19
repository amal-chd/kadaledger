import '../core/money.dart';

class CollectionFollowUp {
  CollectionFollowUp.fromJson(Map json)
    : nextDate = DateTime.tryParse(json['nextDate'] as String? ?? ''),
      note = json['note'] as String,
      revision = json['revision'] as String;

  final DateTime? nextDate;
  final String note;
  final String revision;
}

class CollectionCustomer {
  CollectionCustomer.fromJson(Map json, String currency)
    : id = json['id'] as String,
      name = json['name'] as String,
      balance = Money.fromApi(null, currency, minor: json['balanceMinor']),
      dueDate = DateTime.tryParse(json['dueDate'] as String? ?? ''),
      daysOverdue = json['daysOverdue'] as int,
      followUp = json['followUp'] is Map
          ? CollectionFollowUp.fromJson(json['followUp'] as Map)
          : null;

  final String id;
  final String name;
  final Money balance;
  final DateTime? dueDate;
  final int daysOverdue;
  final CollectionFollowUp? followUp;

  bool followUpIsDue(DateTime today) {
    final nextDate = followUp?.nextDate;
    return nextDate != null && !nextDate.isAfter(today);
  }
}

class CollectionTotal {
  CollectionTotal.fromJson(Map json, String currency)
    : amount = Money.fromApi(null, currency, minor: json['amountMinor']),
      count = json['count'] as int,
      label = json['label'] as String?;

  final Money amount;
  final int count;
  final String? label;
}

class CollectionsOverview {
  factory CollectionsOverview.fromJson(Map json) {
    final currency = json['currency'] as String;
    return CollectionsOverview._(
      today: DateTime.parse(json['today'] as String),
      isPro: json['isPro'] == true,
      outstanding: CollectionTotal.fromJson(
        json['outstanding'] as Map,
        currency,
      ),
      overdue: CollectionTotal.fromJson(json['overdue'] as Map, currency),
      followUpsDue: json['followUpsDue'] as int,
      aging: (json['aging'] as List?)
          ?.whereType<Map>()
          .map((bucket) => CollectionTotal.fromJson(bucket, currency))
          .toList(),
      customers: (json['customers'] as List)
          .whereType<Map>()
          .map((row) => CollectionCustomer.fromJson(row, currency))
          .toList(),
    );
  }

  const CollectionsOverview._({
    required this.today,
    required this.isPro,
    required this.outstanding,
    required this.overdue,
    required this.followUpsDue,
    required this.aging,
    required this.customers,
  });

  final DateTime today;
  final bool isPro;
  final CollectionTotal outstanding;
  final CollectionTotal overdue;
  final int followUpsDue;
  final List<CollectionTotal>? aging;
  final List<CollectionCustomer> customers;
}
