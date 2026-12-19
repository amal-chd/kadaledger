/// Account rules checked on the phone before a request is sent. They mirror
/// the server's `lib/auth-validation.ts`, which has the final say.
library;

String _digits(String s) => s.replaceAll(RegExp(r'\D'), '');

String? phoneProblem(String? value) {
  final digits = _digits(value ?? '');
  if (digits.isEmpty) return 'Enter your phone number';
  return digits.length < 6 || digits.length > 15
      ? 'Enter a valid phone number'
      : null;
}

String? businessNameProblem(String? value) {
  final name = (value ?? '').trim().replaceAll(RegExp(r'\s+'), ' ');
  if (name.isEmpty) return 'Enter your business name';
  return name.length > 120 ? 'Use at most 120 characters' : null;
}

const passwordMin = 8;

/// True when the password is just the account's own phone number.
bool passwordIsPhone(String password, String phone) {
  if (!RegExp(r'^[\d+\s-]+$').hasMatch(password)) return false;
  final pw = _digits(password);
  final full = _digits(phone);
  if (pw.isEmpty || full.isEmpty) return false;
  final local = full.length > 10 ? full.substring(full.length - 10) : full;
  return pw == full || pw == local || (pw.length >= 6 && full.endsWith(pw));
}

bool passwordIsCommon(String password) =>
    RegExp(r'^(.)\1+$').hasMatch(password) ||
    const {
      'password',
      '12345678',
      '123456789',
      'qwertyui',
    }.contains(password.toLowerCase());

String? newPasswordProblem(String? value, String phone) {
  final password = value ?? '';
  if (password.length < passwordMin) {
    return 'Use at least $passwordMin characters';
  }
  if (password.length > 128) return 'Use at most 128 characters';
  if (passwordIsPhone(password, phone)) {
    return "Don't use your phone number as your password";
  }
  return passwordIsCommon(password)
      ? 'That password is too easy to guess'
      : null;
}

String? upiProblem(String value) {
  final v = value.trim();
  return RegExp(
        r'^[A-Za-z0-9._-]{2,256}@[A-Za-z][A-Za-z0-9]{1,63}$',
      ).hasMatch(v)
      ? null
      : 'Enter a UPI ID like yourname@bank';
}
