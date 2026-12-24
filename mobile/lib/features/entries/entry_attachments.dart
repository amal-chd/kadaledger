import 'dart:typed_data';

import 'package:flutter/material.dart';

import '../../core/widgets/glass.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';
import 'package:share_plus/share_plus.dart';

import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../core/api_client.dart';
import '../../core/widgets/upgrade_sheet.dart';
import '../../core/widgets/states.dart';
import '../../data/models.dart';

const maxAttachments = 5;
const maxAttachmentBytes = 5 * 1024 * 1024;

/// Files are private: fetched with the session token, cached in memory for this run.
final attachmentBytesProvider = FutureProvider.family<Uint8List, String>((
  ref,
  id,
) async {
  ref.keepAlive();
  return Uint8List.fromList(
    await ref.watch(repositoryProvider).attachmentBytes(id),
  );
});

final imagePickerProvider = Provider<ImagePicker>((ref) => ImagePicker());

/// Bill / receipt photos on one entry: thumbnails, full-screen view, add (camera or gallery), remove.
class EntryAttachmentsSection extends ConsumerStatefulWidget {
  const EntryAttachmentsSection({
    super.key,
    required this.entry,
    this.onChanged,
  });
  final Entry entry;
  final VoidCallback? onChanged;

  @override
  ConsumerState<EntryAttachmentsSection> createState() =>
      _EntryAttachmentsSectionState();
}

class _EntryAttachmentsSectionState
    extends ConsumerState<EntryAttachmentsSection> {
  late List<Attachment> _list = List.of(widget.entry.attachments);
  bool _busy = false;

  Future<void> _add(ImageSource source) async {
    final XFile? file;
    try {
      // Re-encodes to JPEG at a sensible size (iPhone HEIC photos included).
      file = await ref
          .read(imagePickerProvider)
          .pickImage(
            source: source,
            maxWidth: 1600,
            maxHeight: 1600,
            imageQuality: 80,
          );
    } catch (_) {
      if (mounted) {
        showSnack(
          context,
          source == ImageSource.camera
              ? 'Camera is not available'
              : 'Could not open photos',
          error: true,
        );
      }
      return;
    }
    if (file == null) return;
    final bytes = await file.readAsBytes();
    if (bytes.length > maxAttachmentBytes) {
      if (mounted) {
        showSnack(context, 'That photo is larger than 5 MB', error: true);
      }
      return;
    }
    setState(() => _busy = true);
    try {
      final a = await ref
          .read(repositoryProvider)
          .uploadAttachment(
            widget.entry,
            bytes: bytes,
            filename: 'bill.jpg',
            contentType: 'image/jpeg',
          );
      setState(() => _list = [..._list, a]);
      widget.onChanged?.call();
      if (mounted) showSnack(context, 'Bill attached');
    } on ApiException catch (e) {
      if (!mounted) return;
      if (e.proRequired) {
        await showUpgradeSheet(context, e.message);
      } else {
        showSnack(context, e.message, error: true);
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _remove(Attachment a) async {
    final yes = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Remove this attachment?'),
        content: const Text('It will no longer show on this entry.'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel'),
          ),
          TextButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Remove'),
          ),
        ],
      ),
    );
    if (yes != true) return;
    try {
      await ref.read(repositoryProvider).removeAttachment(a.id);
      setState(() => _list = _list.where((x) => x.id != a.id).toList());
      widget.onChanged?.call();
    } on ApiException catch (e) {
      if (mounted) showSnack(context, e.message, error: true);
    }
  }

  Future<void> _open(Attachment a) async {
    if (a.isImage) {
      await Navigator.of(context).push(
        MaterialPageRoute(
          builder: (_) => _AttachmentViewer(a: a, onRemove: () => _remove(a)),
        ),
      );
      return;
    }
    try {
      final bytes = await ref.read(attachmentBytesProvider(a.id).future);
      await SharePlus.instance.share(
        ShareParams(
          files: [XFile.fromData(bytes, mimeType: a.contentType, name: a.name)],
          fileNameOverrides: [a.name],
        ),
      );
    } on ApiException catch (e) {
      if (mounted) showSnack(context, e.message, error: true);
    }
  }

  void _chooseSource() => showGlassSheet<void>(
    context: context,
    showDragHandle: true,
    builder: (ctx) => SafeArea(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          ListTile(
            key: const Key('attach.camera'),
            leading: const Icon(Icons.photo_camera_outlined),
            title: const Text('Take a photo'),
            onTap: () {
              Navigator.pop(ctx);
              _add(ImageSource.camera);
            },
          ),
          ListTile(
            key: const Key('attach.gallery'),
            leading: const Icon(Icons.photo_library_outlined),
            title: const Text('Choose from photos'),
            onTap: () {
              Navigator.pop(ctx);
              _add(ImageSource.gallery);
            },
          ),
          const SizedBox(height: Space.s),
        ],
      ),
    ),
  );

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Text(
              'Bills & receipts',
              style: t.textTheme.titleSmall?.copyWith(
                fontWeight: FontWeight.w700,
              ),
            ),
            const Spacer(),
            if (_list.length < maxAttachments)
              TextButton.icon(
                key: const Key('entry.attach'),
                onPressed: _busy ? null : _chooseSource,
                icon: _busy
                    ? const SizedBox(
                        width: 16,
                        height: 16,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : const Icon(Icons.add_a_photo_outlined, size: 18),
                label: Text(_busy ? 'Uploading…' : 'Attach'),
              ),
          ],
        ),
        if (_list.isEmpty)
          Text(
            'Attach a photo of the bill so there’s no doubt later.',
            style: t.textTheme.bodySmall?.copyWith(
              color: t.colorScheme.onSurfaceVariant,
            ),
          )
        else
          SizedBox(
            height: 84,
            child: ListView.separated(
              scrollDirection: Axis.horizontal,
              itemCount: _list.length,
              separatorBuilder: (_, _) => const SizedBox(width: Space.s),
              itemBuilder: (_, i) =>
                  _Thumb(a: _list[i], onTap: () => _open(_list[i])),
            ),
          ),
      ],
    );
  }
}

class _Thumb extends ConsumerWidget {
  const _Thumb({required this.a, required this.onTap});
  final Attachment a;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = Theme.of(context);
    final child = !a.isImage
        ? Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              const Icon(Icons.picture_as_pdf_outlined),
              Text('PDF', style: t.textTheme.labelSmall),
            ],
          )
        : ref
              .watch(attachmentBytesProvider(a.id))
              .when(
                data: (b) => Image.memory(
                  b,
                  fit: BoxFit.cover,
                  width: 84,
                  height: 84,
                  gaplessPlayback: true,
                ),
                loading: () => const Center(
                  child: SizedBox(
                    width: 18,
                    height: 18,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  ),
                ),
                error: (_, _) => const Icon(Icons.broken_image_outlined),
              );
    return Semantics(
      button: true,
      label: 'Open ${a.name}',
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        child: Ink(
          width: 84,
          height: 84,
          decoration: BoxDecoration(
            color: t.colorScheme.surfaceContainerHighest,
            borderRadius: BorderRadius.circular(12),
          ),
          child: ClipRRect(
            borderRadius: BorderRadius.circular(12),
            child: child,
          ),
        ),
      ),
    );
  }
}

class _AttachmentViewer extends ConsumerWidget {
  const _AttachmentViewer({required this.a, required this.onRemove});
  final Attachment a;
  final Future<void> Function() onRemove;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final bytes = ref.watch(attachmentBytesProvider(a.id));
    return Scaffold(
      backgroundColor: Colors.black,
      appBar: AppBar(
        backgroundColor: Colors.black,
        foregroundColor: Colors.white,
        title: Text(a.name),
        actions: [
          IconButton(
            tooltip: 'Share',
            icon: const Icon(Icons.ios_share_rounded),
            onPressed: bytes.hasValue
                ? () => SharePlus.instance.share(
                    ShareParams(
                      files: [
                        XFile.fromData(
                          bytes.requireValue,
                          mimeType: a.contentType,
                          name: a.name,
                        ),
                      ],
                      fileNameOverrides: [a.name],
                    ),
                  )
                : null,
          ),
          IconButton(
            tooltip: 'Remove',
            icon: const Icon(Icons.delete_outline_rounded),
            onPressed: () async {
              await onRemove();
              if (context.mounted) Navigator.pop(context);
            },
          ),
        ],
      ),
      body: bytes.when(
        data: (b) => InteractiveViewer(
          maxScale: 5,
          child: Center(child: Image.memory(b)),
        ),
        loading: () => const Center(child: CircularProgressIndicator()),
        error: (e, _) => Center(
          child: Text('$e', style: const TextStyle(color: Colors.white)),
        ),
      ),
    );
  }
}
