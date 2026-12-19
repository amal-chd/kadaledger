import 'package:flutter/material.dart';

import '../core/money.dart';

/// Expense categories, matching the server's codes.
class ExpenseCategory {
  const ExpenseCategory(this.code, this.label, this.icon);
  final String code;
  final String label;
  final IconData icon;

  static const all = [
    ExpenseCategory('RENT', 'Rent', Icons.store_mall_directory_outlined),
    ExpenseCategory('SALARY', 'Salary & wages', Icons.badge_outlined),
    ExpenseCategory(
      'UTILITIES',
      'Electricity, water, internet',
      Icons.bolt_outlined,
    ),
    ExpenseCategory(
      'TRANSPORT',
      'Transport & delivery',
      Icons.local_shipping_outlined,
    ),
    ExpenseCategory('SUPPLIES', 'Shop supplies', Icons.inventory_2_outlined),
    ExpenseCategory('FOOD', 'Tea & food', Icons.local_cafe_outlined),
    ExpenseCategory(
      'MAINTENANCE',
      'Repairs & maintenance',
      Icons.build_outlined,
    ),
    ExpenseCategory('OTHER', 'Other', Icons.more_horiz_rounded),
  ];

  static ExpenseCategory of(String code) =>
      all.firstWhere((c) => c.code == code, orElse: () => all.last);
}

const paymentModes = {
  'CASH': 'Cash',
  'UPI': 'UPI',
  'BANK': 'Bank',
  'CARD': 'Card',
};

class Expense {
  Expense.fromJson(Map j, String currency)
    : id = j['id'] as String,
      category = ExpenseCategory.of(j['category'] as String? ?? 'OTHER'),
      amount = Money.fromApi(null, currency, minor: j['amountMinor']),
      date = DateTime.parse(j['date'] as String),
      paymentMode = j['paymentMode'] as String? ?? 'CASH',
      note = j['note'] as String?;

  final String id;
  final ExpenseCategory category;
  final Money amount;
  final DateTime date;
  final String paymentMode;
  final String? note;
}

class CategoryTotal {
  CategoryTotal(this.category, this.total, this.count);
  final ExpenseCategory category;
  final Money total;
  final int count;
}

class ExpenseList {
  factory ExpenseList.fromJson(Map j) {
    final currency = j['currency'] as String? ?? 'INR';
    final s = j['summary'] as Map;
    return ExpenseList._(
      currency: currency,
      expenses: [
        for (final e in (j['expenses'] as List).whereType<Map>())
          Expense.fromJson(e, currency),
      ],
      total: Money.fromApi(null, currency, minor: s['totalMinor']),
      byCategory: [
        for (final c in (s['byCategory'] as List).whereType<Map>())
          CategoryTotal(
            ExpenseCategory.of(c['category'] as String),
            Money.fromApi(null, currency, minor: c['totalMinor']),
            c['count'] as int,
          ),
      ],
    );
  }
  ExpenseList._({
    required this.currency,
    required this.expenses,
    required this.total,
    required this.byCategory,
  });

  final String currency;
  final List<Expense> expenses;
  final Money total;
  final List<CategoryTotal> byCategory;
}
