package app.komanacre;

/** A problem to show to the reader. Again means that a second try may work. */
final class PageException extends Exception {
    final boolean again;
    PageException(String text, boolean again) { super(text); this.again = again; }
}
