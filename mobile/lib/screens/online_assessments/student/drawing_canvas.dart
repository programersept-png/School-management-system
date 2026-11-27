import 'dart:typed_data';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';

class DrawingStroke {
  DrawingStroke({required this.color, required this.width});

  final Color color;
  final double width;
  final List<Offset> points = [];

  Map<String, dynamic> toJson() => {
    'color': color.toARGB32(),
    'width': width,
    'points': points.map((point) => [point.dx, point.dy]).toList(),
  };

  factory DrawingStroke.fromJson(Map<String, dynamic> json) =>
      DrawingStroke(
          color: Color((json['color'] as num?)?.toInt() ?? 0xFF111827),
          width: (json['width'] as num?)?.toDouble() ?? 3,
        )
        ..points.addAll(
          ((json['points'] as List?) ?? const [])
              .whereType<List>()
              .where((point) => point.length >= 2)
              .map(
                (point) => Offset(
                  (point[0] as num).toDouble(),
                  (point[1] as num).toDouble(),
                ),
              ),
        );
}

class DrawingDocument {
  DrawingDocument();

  final List<DrawingStroke> strokes = [];

  bool get isEmpty => strokes.every((stroke) => stroke.points.isEmpty);
  bool get isNotEmpty => !isEmpty;

  void undo() {
    if (strokes.isNotEmpty) strokes.removeLast();
  }

  void clear() => strokes.clear();

  Map<String, dynamic> toJson() => {
    'strokes': strokes.map((stroke) => stroke.toJson()).toList(),
  };

  factory DrawingDocument.fromJson(Map<String, dynamic> json) {
    final document = DrawingDocument();
    for (final item
        in (json['strokes'] as List? ?? const []).whereType<Map>()) {
      document.strokes.add(
        DrawingStroke.fromJson(Map<String, dynamic>.from(item)),
      );
    }
    return document;
  }
}

class DrawingCanvas extends StatefulWidget {
  const DrawingCanvas({
    super.key,
    required this.document,
    required this.onChanged,
    required this.boundaryKey,
    this.enabled = true,
  });

  final DrawingDocument document;
  final VoidCallback onChanged;
  final GlobalKey boundaryKey;
  final bool enabled;

  @override
  State<DrawingCanvas> createState() => _DrawingCanvasState();
}

class _DrawingCanvasState extends State<DrawingCanvas> {
  Color _color = const Color(0xFF111827);
  double _width = 3;
  DrawingStroke? _activeStroke;

  void _changed() {
    widget.onChanged();
    setState(() {});
  }

  Offset _point(Offset globalPosition) {
    final renderObject = widget.boundaryKey.currentContext?.findRenderObject();
    if (renderObject is! RenderBox) return globalPosition;
    return renderObject.globalToLocal(globalPosition);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Wrap(
          spacing: 8,
          runSpacing: 8,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            for (final color in const [
              Color(0xFF111827),
              Color(0xFFDC2626),
              Color(0xFF2563EB),
              Color(0xFF059669),
              Color(0xFFD97706),
            ])
              GestureDetector(
                onTap: widget.enabled
                    ? () => setState(() => _color = color)
                    : null,
                child: Container(
                  width: 30,
                  height: 30,
                  decoration: BoxDecoration(
                    color: color,
                    shape: BoxShape.circle,
                    border: Border.all(
                      color: _color == color
                          ? theme.colorScheme.onSurface
                          : Colors.transparent,
                      width: 2,
                    ),
                  ),
                  child: _color == color
                      ? const Icon(Icons.check, color: Colors.white, size: 16)
                      : null,
                ),
              ),
            const SizedBox(width: 4),
            IconButton(
              tooltip: 'Undo stroke',
              onPressed: widget.enabled && widget.document.isNotEmpty
                  ? () {
                      widget.document.undo();
                      _changed();
                    }
                  : null,
              icon: const Icon(Icons.undo_rounded),
            ),
            IconButton(
              tooltip: 'Clear drawing',
              onPressed: widget.enabled && widget.document.isNotEmpty
                  ? () {
                      widget.document.clear();
                      _changed();
                    }
                  : null,
              icon: const Icon(Icons.delete_outline_rounded),
            ),
          ],
        ),
        const SizedBox(height: 8),
        RepaintBoundary(
          key: widget.boundaryKey,
          child: Container(
            height: 300,
            width: double.infinity,
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: theme.colorScheme.outlineVariant),
            ),
            clipBehavior: Clip.antiAlias,
            child: GestureDetector(
              behavior: HitTestBehavior.opaque,
              onPanStart: widget.enabled
                  ? (details) {
                      _activeStroke = DrawingStroke(
                        color: _color,
                        width: _width,
                      )..points.add(_point(details.globalPosition));
                      widget.document.strokes.add(_activeStroke!);
                      _changed();
                    }
                  : null,
              onPanUpdate: widget.enabled
                  ? (details) {
                      if (_activeStroke == null) return;
                      _activeStroke!.points.add(_point(details.globalPosition));
                      _changed();
                    }
                  : null,
              onPanEnd: widget.enabled ? (_) => _activeStroke = null : null,
              child: CustomPaint(
                painter: _DrawingPainter(widget.document),
                size: Size.infinite,
              ),
            ),
          ),
        ),
        const SizedBox(height: 6),
        Text(
          'Draw your answer, then save it as a PNG attachment.',
          style: theme.textTheme.bodySmall,
        ),
      ],
    );
  }
}

class _DrawingPainter extends CustomPainter {
  _DrawingPainter(this.document);

  final DrawingDocument document;

  @override
  void paint(Canvas canvas, Size size) {
    for (final stroke in document.strokes) {
      if (stroke.points.isEmpty) continue;
      final paint = Paint()
        ..color = stroke.color
        ..strokeWidth = stroke.width
        ..strokeCap = StrokeCap.round
        ..strokeJoin = StrokeJoin.round
        ..style = PaintingStyle.stroke;
      if (stroke.points.length == 1) {
        canvas.drawCircle(
          stroke.points.first,
          stroke.width / 2,
          paint..style = PaintingStyle.fill,
        );
        continue;
      }
      final path = Path()
        ..moveTo(stroke.points.first.dx, stroke.points.first.dy);
      for (final point in stroke.points.skip(1)) {
        path.lineTo(point.dx, point.dy);
      }
      canvas.drawPath(path, paint);
    }
  }

  @override
  bool shouldRepaint(covariant _DrawingPainter oldDelegate) =>
      oldDelegate.document != document;
}

Future<Uint8List> exportDrawingPng(GlobalKey boundaryKey) async {
  final boundary = boundaryKey.currentContext?.findRenderObject();
  if (boundary is! RenderRepaintBoundary) {
    throw StateError('The drawing canvas is not ready.');
  }
  final image = await boundary.toImage(pixelRatio: 2);
  final data = await image.toByteData(format: ui.ImageByteFormat.png);
  image.dispose();
  if (data == null) throw StateError('Unable to export the drawing.');
  return data.buffer.asUint8List(data.offsetInBytes, data.lengthInBytes);
}
