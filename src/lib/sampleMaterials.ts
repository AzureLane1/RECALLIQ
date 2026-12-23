import { analyzeStudyMaterial } from './analyzer';
import type { StudyMaterial } from '../types';

const BIOLOGY_NOTES = `# Cell Structure and Organelles
Eukaryotic cells contain specialized membrane-bound organelles that carry out distinct life processes.
Nucleus: Stores the cell's genetic material (DNA) and coordinates growth, metabolism, and reproduction.
Mitochondria: Generates most of the cell's supply of adenosine triphosphate (ATP) through cellular respiration.
Ribosomes: Synthesizes proteins by translating messenger RNA (mRNA) instructions into amino acid chains.
Endoplasmic Reticulum: A network of membranes responsible for protein folding, lipid synthesis, and intracellular transport.
Golgi Apparatus: Modifies, sorts, and packages proteins and lipids into vesicles for secretion or delivery.
Lysosomes: Contains digestive enzymes that break down worn-out organelles, cellular waste, and engulfed pathogens.
Cell Membrane: A phospholipid bilayer that regulates what enters and exits the cell through selective permeability.

# Photosynthesis and Cellular Respiration
Photosynthesis converts light energy into chemical energy stored inside glucose molecules inside chloroplasts.
Chlorophyll: The green pigment located in thylakoid membranes that absorbs sunlight during photosynthesis.
Light-Dependent Reactions: Capture solar energy to split water molecules, releasing oxygen and producing ATP and NADPH.
Calvin Cycle: Uses ATP and NADPH in the stroma to fix carbon dioxide into glucose sugars.
Cellular Respiration: Breaks down glucose in the presence of oxygen to release usable ATP, carbon dioxide, and water.
Glycolysis: The first stage of cellular respiration that occurs in the cytoplasm and splits glucose into two pyruvate molecules.
Krebs Cycle: Oxidizes pyruvate derivatives inside the mitochondrial matrix to generate electron carriers NADH and FADH2.
Electron Transport Chain: Uses energy from electron carriers to pump protons and drive ATP synthase, producing roughly 32 ATP molecules per glucose.

# DNA Replication and Gene Expression
Genetic information flows from DNA to RNA to proteins, a principle known as the central dogma of molecular biology.
DNA Polymerase: An enzyme that builds new DNA strands by adding complementary nucleotides during replication.
Helicase: Unwinds the double helix by breaking hydrogen bonds between complementary nitrogenous base pairs.
Transcription: The process of copying a DNA gene sequence into a complementary messenger RNA strand inside the nucleus.
Translation: The ribosome-driven process of decoding mRNA codons into a specific sequence of amino acids.
Codon: A sequence of three consecutive mRNA nucleotides that specifies a particular amino acid or stop signal.
Mutation: A permanent alteration in the nucleotide sequence of DNA that can affect protein structure and function.

# Mitosis and Meiosis
Cell division enables growth, tissue repair, and sexual reproduction across living organisms.
Mitosis: Produces two genetically identical diploid daughter cells for somatic growth and tissue repair.
Meiosis: Produces four genetically distinct haploid gametes containing half the chromosome number of the parent cell.
Crossing Over: The exchange of genetic segments between homologous chromosomes during prophase I of meiosis, increasing genetic diversity.
Cytokinesis: The final physical division of the cytoplasm that separates newly formed daughter cells.`;

const OS_NOTES = `# Processes and Threads
An operating system manages hardware resources and provides an execution environment for application programs.
Process: An independent program in execution with its own isolated virtual address space, memory, and open resources.
Thread: The smallest unit of CPU execution inside a process that shares memory and resources with sibling threads.
Context Switch: The mechanism where the operating system saves the CPU state of a running process and loads the state of another.
Process Control Block: A kernel data structure storing a process's state, program counter, CPU registers, and scheduling priority.
Preemptive Scheduling: Allows the operating system to interrupt a currently running process and reassign the CPU to a higher-priority task.

# CPU Scheduling Algorithms
Scheduling determines which ready process receives CPU time in order to balance throughput, latency, and fairness.
First-Come First-Served: Executes processes strictly in arrival order, which can cause the convoy effect behind long jobs.
Shortest Job Next: Selects the waiting process with the smallest burst time to minimize average waiting time.
Round Robin: Assigns each process a fixed time quantum in a cyclic queue to keep interactive systems responsive.
Starvation: Occurs when low-priority processes wait indefinitely because higher-priority tasks continuously take the CPU.
Aging: A technique that gradually increases the priority of waiting processes over time to prevent starvation.

# Memory Management and Virtual Memory
Modern operating systems isolate programs and extend physical RAM through paging and virtual memory abstractions.
Virtual Memory: Gives each process the illusion of a large, contiguous private memory space independent of physical RAM size.
Paging: Divides logical memory into fixed-size pages and physical memory into matching frames to eliminate external fragmentation.
Page Table: Maps a process's virtual page numbers to physical frame numbers in main memory.
Page Fault: An interrupt triggered when a program accesses a memory page that is currently stored on disk instead of RAM.
Thrashing: Severe performance degradation caused when the system spends more time swapping pages than executing instructions.
Translation Lookaside Buffer: A high-speed hardware cache that stores recent virtual-to-physical page translations for fast lookup.

# Deadlocks and Synchronization
Concurrent threads accessing shared data must coordinate carefully to avoid race conditions and circular waits.
Mutex: A mutual exclusion lock ensuring only one thread accesses a critical section at a time.
Semaphore: A signaling synchronization variable using atomic counters to coordinate access among multiple threads.
Race Condition: A bug occurring when program output depends on the unpredictable timing of concurrent threads modifying shared state.
Deadlock: A permanent stall where a group of processes each holds a resource while waiting for another resource held within the group.
Circular Wait: A deadlock condition in which a closed chain of processes each waits for a resource held by the next process.`;

const HISTORY_NOTES = `# Origins of the Industrial Revolution
The Industrial Revolution began in Great Britain during the late eighteenth century before spreading across Europe and North America.
Agricultural Revolution: Introduced crop rotation, selective breeding, and enclosure acts that boosted food supply and freed rural labor.
Enclosure Acts: Laws consolidating common farmland into privately owned estates, pushing displaced workers toward industrial cities.
Cottage Industry: Small-scale domestic manufacturing performed in homes before factories centralized labor and machinery.
Coal and Iron: Abundant British deposits of coal and iron ore provided the fuel and raw materials needed for mechanized industry.

# Key Inventions and Steam Power
Technological breakthroughs transformed textiles, mining, and factory productivity between 1760 and 1840.
Spinning Jenny: Invented by James Hargreaves in 1764 to allow a single worker to spin multiple spools of thread simultaneously.
Steam Engine: Improved by James Watt in 1769 with a separate condenser, making coal-powered factories independent of river currents.
Power Loom: Mechanized cloth weaving, dramatically reducing textile costs and expanding mass production.
Cotton Gin: Patented by Eli Whitney in 1793 to separate cotton seeds from fibers rapidly, accelerating demand for raw cotton.

# Transportation and Urbanization
Faster transport linked mines, factories, and global markets while reshaping human settlement patterns.
Railroads: Steam-powered locomotives lowered freight costs, accelerated inland trade, and standardized national timekeeping.
Canals: Artificial waterways engineered to transport heavy coal and manufactured goods efficiently before railways dominated.
Urbanization: The rapid migration of rural populations into crowded industrial cities seeking factory wages.
Factory System: Centralized production under one roof using steam machinery, fixed shifts, and strict division of labor.

# Social Impact and Reform Movements
Rapid industrialization generated immense wealth alongside harsh working conditions that sparked political reform.
Labor Unions: Organized groups of workers advocating collectively for fair wages, shorter workdays, and safer factory conditions.
Factory Acts: Nineteenth-century British laws restricting child labor hours and establishing minimum safety standards in mills.
Luddite Movement: Artisans and textile workers who destroyed mechanized looms to protest wage cuts and job displacement.
Standard of Living: Over the long term industrialization increased consumer goods access, though early urban workers endured severe hardship.`;

export function buildSampleMaterials(): StudyMaterial[] {
  return [
    analyzeStudyMaterial({
      id: 'sample_biology',
      title: 'Cell Biology & Genetics',
      fileName: 'Cell_Biology_Notes.md',
      fileType: 'sample',
      fileSizeBytes: BIOLOGY_NOTES.length,
      text: BIOLOGY_NOTES,
      isSample: true,
    }),
    analyzeStudyMaterial({
      id: 'sample_os',
      title: 'Operating Systems Fundamentals',
      fileName: 'OS_Lecture_Summary.md',
      fileType: 'sample',
      fileSizeBytes: OS_NOTES.length,
      text: OS_NOTES,
      isSample: true,
    }),
    analyzeStudyMaterial({
      id: 'sample_history',
      title: 'The Industrial Revolution',
      fileName: 'Industrial_Revolution_Guide.md',
      fileType: 'sample',
      fileSizeBytes: HISTORY_NOTES.length,
      text: HISTORY_NOTES,
      isSample: true,
    }),
  ];
}
